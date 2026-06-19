// ──────────────────────────────────────────────────────
//  Auction routes
//
//  GET    /api/auctions              – list / search / filter
//  GET    /api/auctions/:id          – single auction details
//  POST   /api/auctions              – create auction (auth)
//  PUT    /api/auctions/:id          – update auction (owner or admin)
//  DELETE /api/auctions/:id          – delete auction (owner or admin)
//  GET    /api/auctions/:id/bids     – bid history
//  POST   /api/auctions/:id/bids     – place bid (auth)
//  GET    /api/auctions/:id/watchlist – check watchlist status (auth)
//  POST   /api/auctions/:id/watch    – add to watchlist (auth)
//  DELETE /api/auctions/:id/watch    – remove from watchlist (auth)
//  POST   /api/auctions/:id/view     – increment view count
// ──────────────────────────────────────────────────────

import { ok, err, uuid, parsePagination } from '../lib/response';
import { requireAuth } from '../middleware/auth';
import type { Env } from '../types/env';
import type { AuctionRow } from '../types/models';

// ─── helpers ─────────────────────────────────────────

async function buildAuctionResponse(row: AuctionRow, env: Env) {
  // Fetch images
  const imgs = await env.DB.prepare(
    'SELECT r2_key, position FROM auction_images WHERE auction_id = ? ORDER BY position',
  ).bind(row.id).all<{ r2_key: string; position: number }>();

  // Fetch seller
  const seller = await env.DB.prepare(
    'SELECT id, name, avatar_key, rating, location, auctions_won, created_at FROM users WHERE id = ?',
  ).bind(row.seller_id).first<{ id: string; name: string; avatar_key: string | null; rating: number; location: string; auctions_won: number; created_at: string }>();

  // Fetch badges
  const badges = await env.DB.prepare(
    `SELECT cb.id, cb.name, cb.icon FROM auction_badges ab
     JOIN custom_badges cb ON ab.badge_id = cb.id WHERE ab.auction_id = ?`,
  ).bind(row.id).all<{ id: string; name: string; icon: string }>();

  return {
    id:                       row.id,
    title:                    row.title,
    description:              row.description,
    category:                 row.category,
    condition:                row.condition,
    location:                 row.location,
    images:                   (imgs.results ?? []).map((i) => `/api/assets/${i.r2_key}`),
    amazonPrice:              row.amazon_price,
    amazonUrl:                row.amazon_url,
    websitePrice:             row.website_price,
    websiteUrl:               row.website_url,
    reservePrice:             row.reserve_price,
    startingBid:              row.starting_bid,
    bidIncrement:             row.bid_increment,
    currentBid:               row.current_bid,
    bidderCount:              row.bidder_count,
    watchCount:               row.watch_count,
    viewCount:                row.view_count,
    status:                   computeStatus(row),
    featured:                 !!row.featured,
    hasFreeShipping:          !!row.has_free_shipping,
    hasAuthenticityGuarantee: !!row.has_authenticity_guarantee,
    hasEasyReturns:           !!row.has_easy_returns,
    conditionDetails:         row.condition_details,
    customBadgeIds:           (badges.results ?? []).map((b) => b.id),
    startTime:                row.start_time,
    endTime:                  row.end_time,
    createdAt:                row.created_at,
    seller: seller
      ? {
          id:          seller.id,
          name:        seller.name,
          avatar:      seller.avatar_key ? `/api/assets/${seller.avatar_key}` : null,
          rating:      seller.rating,
          location:    seller.location,
          auctionsCount: seller.auctions_won,
          memberSince: seller.created_at,
        }
      : null,
  };
}

function computeStatus(row: AuctionRow): string {
  const now     = Date.now();
  const start   = new Date(row.start_time).getTime();
  const end     = new Date(row.end_time).getTime();
  const tenMins = 10 * 60 * 1000;
  if (now < start) return 'upcoming';
  if (now > end)   return 'ended';
  if (end - now < tenMins) return 'ending_soon';
  return 'live';
}

// ─── List / Search ────────────────────────────────────

export async function handleListAuctions(request: Request, env: Env): Promise<Response> {
  const url       = new URL(request.url);
  const { limit, offset, page } = parsePagination(url);

  const category = url.searchParams.get('category');
  const status   = url.searchParams.get('status');
  const search   = url.searchParams.get('q');
  const sortBy   = url.searchParams.get('sortBy') || 'ending_soon';
  const featured = url.searchParams.get('featured');
  const minPrice = parseFloat(url.searchParams.get('minPrice') || '0');
  const maxPrice = parseFloat(url.searchParams.get('maxPrice') || '999999999');

  const conditions: string[]  = [];
  const bindings:   unknown[] = [];

  if (category)         { conditions.push('a.category = ?');        bindings.push(category); }
  if (status)           { conditions.push('a.status = ?');           bindings.push(status); }
  if (featured === '1') { conditions.push('a.featured = 1'); }
  if (search)           { conditions.push('(a.title LIKE ? OR a.description LIKE ?)'); bindings.push(`%${search}%`, `%${search}%`); }

  conditions.push('a.current_bid >= ? AND a.current_bid <= ?');
  bindings.push(minPrice, maxPrice);

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const orderMap: Record<string, string> = {
    ending_soon: 'a.end_time ASC',
    newest:      'a.created_at DESC',
    price_low:   'a.current_bid ASC',
    price_high:  'a.current_bid DESC',
    most_bids:   'a.bidder_count DESC',
  };
  const order = orderMap[sortBy] || 'a.end_time ASC';

  const countStmt  = env.DB.prepare(`SELECT COUNT(*) as total FROM auctions a ${where}`).bind(...bindings);
  const listStmt   = env.DB.prepare(
    `SELECT a.* FROM auctions a ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
  ).bind(...bindings, limit, offset);

  const [countResult, listResult] = await Promise.all([countStmt.first<{ total: number }>(), listStmt.all<AuctionRow>()]);

  const total   = countResult?.total ?? 0;
  const rows    = listResult.results ?? [];
  const auctions = await Promise.all(rows.map((r) => buildAuctionResponse(r, env)));

  return ok({ data: auctions, total, page, limit, hasMore: offset + limit < total }, env);
}

// ─── Get single auction ───────────────────────────────

export async function handleGetAuction(request: Request, env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare('SELECT * FROM auctions WHERE id = ?').bind(id).first<AuctionRow>();
  if (!row) return err('Auction not found', env, 404);
  const data = await buildAuctionResponse(row, env);
  return ok(data, env);
}

// ─── Create auction ───────────────────────────────────

export async function handleCreateAuction(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON body', env, 400);
  }

  const required = ['title', 'category', 'startingBid', 'startTime', 'endTime'];
  for (const field of required) {
    if (!body[field]) return err(`${field} is required`, env, 400);
  }

  const id  = uuid();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO auctions (
      id, seller_id, title, description, category, condition, location,
      amazon_price, amazon_url, website_price, website_url, reserve_price,
      starting_bid, bid_increment, current_bid, status,
      has_free_shipping, has_authenticity_guarantee, has_easy_returns,
      condition_details, featured, start_time, end_time, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id,
    auth.user.sub,
    body.title,
    body.description ?? '',
    body.category,
    body.condition ?? 'used',
    body.location ?? '',
    body.amazonPrice ?? null,
    body.amazonUrl ?? null,
    body.websitePrice ?? null,
    body.websiteUrl ?? null,
    body.reservePrice ?? null,
    body.startingBid,
    body.bidIncrement ?? 1,
    body.startingBid,   // current_bid = startingBid initially
    'upcoming',
    body.hasFreeShipping ? 1 : 0,
    body.hasAuthenticityGuarantee ? 1 : 0,
    body.hasEasyReturns ? 1 : 0,
    body.conditionDetails ?? null,
    body.featured && auth.user.isAdmin ? 1 : 0,
    body.startTime,
    body.endTime,
    now,
    now,
  ).run();

  const row  = await env.DB.prepare('SELECT * FROM auctions WHERE id = ?').bind(id).first<AuctionRow>();
  const data = await buildAuctionResponse(row!, env);
  return ok(data, env, 201);
}

// ─── Update auction ───────────────────────────────────

export async function handleUpdateAuction(
  request: Request,
  env: Env,
  id: string,
): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const row = await env.DB.prepare('SELECT * FROM auctions WHERE id = ?').bind(id).first<AuctionRow>();
  if (!row) return err('Auction not found', env, 404);
  if (row.seller_id !== auth.user.sub && !auth.user.isAdmin) {
    return err('Forbidden', env, 403);
  }
  if (row.status !== 'upcoming' && !auth.user.isAdmin) {
    return err('Cannot edit a live or ended auction', env, 400);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON body', env, 400);
  }

  const allowed = [
    'title', 'description', 'location', 'amazonPrice', 'amazonUrl',
    'websitePrice', 'websiteUrl', 'reservePrice', 'bidIncrement',
    'hasFreeShipping', 'hasAuthenticityGuarantee', 'hasEasyReturns',
    'conditionDetails', 'startTime', 'endTime', 'featured', 'status',
  ] as const;

  const updates: string[] = [];
  const vals: unknown[]   = [];

  for (const key of allowed) {
    if (key in body) {
      const col = key
        .replace(/([A-Z])/g, '_$1')
        .toLowerCase();
      updates.push(`${col} = ?`);
      const val = body[key];
      vals.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
    }
  }

  if (updates.length === 0) return err('No fields to update', env, 400);

  updates.push('updated_at = ?');
  vals.push(new Date().toISOString(), id);

  await env.DB.prepare(
    `UPDATE auctions SET ${updates.join(', ')} WHERE id = ?`,
  ).bind(...vals).run();

  const updated = await env.DB.prepare('SELECT * FROM auctions WHERE id = ?').bind(id).first<AuctionRow>();
  return ok(await buildAuctionResponse(updated!, env), env);
}

// ─── Delete auction ───────────────────────────────────

export async function handleDeleteAuction(
  request: Request,
  env: Env,
  id: string,
): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const row = await env.DB.prepare('SELECT seller_id, status FROM auctions WHERE id = ?').bind(id).first<{ seller_id: string; status: string }>();
  if (!row) return err('Auction not found', env, 404);
  if (row.seller_id !== auth.user.sub && !auth.user.isAdmin) return err('Forbidden', env, 403);
  if (row.status === 'live' && !auth.user.isAdmin) return err('Cannot delete a live auction', env, 400);

  await env.DB.prepare('DELETE FROM auctions WHERE id = ?').bind(id).run();
  return ok({ message: 'Deleted' }, env);
}

// ─── Get bids ─────────────────────────────────────────

export async function handleGetBids(request: Request, env: Env, auctionId: string): Promise<Response> {
  const url = new URL(request.url);
  const { limit, offset, page } = parsePagination(url);

  const exists = await env.DB.prepare('SELECT id FROM auctions WHERE id = ?').bind(auctionId).first();
  if (!exists) return err('Auction not found', env, 404);

  const [countRow, rows] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) as total FROM bids WHERE auction_id = ?').bind(auctionId).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT b.id, b.amount, b.is_highest, b.created_at, u.name as bidder_name
       FROM bids b JOIN users u ON b.bidder_id = u.id
       WHERE b.auction_id = ? ORDER BY b.amount DESC LIMIT ? OFFSET ?`,
    ).bind(auctionId, limit, offset).all<{ id: string; amount: number; is_highest: number; created_at: string; bidder_name: string }>(),
  ]);

  const bids = (rows.results ?? []).map((b) => ({
    id:          b.id,
    auctionId,
    bidderName:  b.bidder_name,
    amount:      b.amount,
    isHighest:   !!b.is_highest,
    timestamp:   b.created_at,
  }));

  return ok({ data: bids, total: countRow?.total ?? 0, page, limit, hasMore: offset + limit < (countRow?.total ?? 0) }, env);
}

// ─── Place bid ────────────────────────────────────────

export async function handlePlaceBid(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const auction = await env.DB.prepare('SELECT * FROM auctions WHERE id = ?').bind(auctionId).first<AuctionRow>();
  if (!auction) return err('Auction not found', env, 404);

  const realStatus = computeStatus(auction);
  if (realStatus === 'ended')    return err('Auction has ended', env, 400, 'AUCTION_ENDED');
  if (realStatus === 'upcoming') return err('Auction has not started yet', env, 400, 'NOT_STARTED');
  if (auction.seller_id === auth.user.sub) return err('You cannot bid on your own auction', env, 400);

  let body: { amount?: number };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON body', env, 400);
  }

  if (!body.amount || typeof body.amount !== 'number') return err('amount is required', env, 400);

  const minBid = auction.current_bid + auction.bid_increment;
  if (body.amount < minBid) {
    return err(`Bid must be at least ${minBid}`, env, 400, 'BID_TOO_LOW');
  }

  const bidId = uuid();
  const now   = new Date().toISOString();

  // Clear previous highest bids
  await env.DB.prepare('UPDATE bids SET is_highest = 0 WHERE auction_id = ?').bind(auctionId).run();

  // Insert new bid
  await env.DB.prepare(
    'INSERT INTO bids (id, auction_id, bidder_id, amount, is_highest, created_at) VALUES (?, ?, ?, ?, 1, ?)',
  ).bind(bidId, auctionId, auth.user.sub, body.amount, now).run();

  // Update auction current bid
  await env.DB.prepare(
    `UPDATE auctions SET current_bid = ?, bidder_count = bidder_count + 1, updated_at = ?
     WHERE id = ?`,
  ).bind(body.amount, now, auctionId).run();

  // Update user total_bids
  await env.DB.prepare('UPDATE users SET total_bids = total_bids + 1 WHERE id = ?').bind(auth.user.sub).run();

  // Notify previous highest bidder (best-effort)
  const prevHighest = await env.DB.prepare(
    `SELECT bidder_id FROM bids WHERE auction_id = ? AND bidder_id != ? AND is_highest = 0
     ORDER BY amount DESC LIMIT 1`,
  ).bind(auctionId, auth.user.sub).first<{ bidder_id: string }>();

  if (prevHighest) {
    await env.DB.prepare(
      `INSERT INTO notifications (id, user_id, type, title, message, auction_id, created_at)
       VALUES (?, ?, 'outbid', 'You've been outbid', ?, ?, ?)`,
    ).bind(uuid(), prevHighest.bidder_id, `Someone outbid you on "${auction.title}"`, auctionId, now).run();
  }

  return ok({
    id:        bidId,
    auctionId,
    amount:    body.amount,
    isHighest: true,
    timestamp: now,
  }, env, 201);
}

// ─── Watchlist ────────────────────────────────────────

export async function handleWatchlistStatus(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const row = await env.DB.prepare(
    'SELECT 1 FROM watchlist WHERE user_id = ? AND auction_id = ?',
  ).bind(auth.user.sub, auctionId).first();

  return ok({ watching: !!row }, env);
}

export async function handleAddWatch(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const exists = await env.DB.prepare('SELECT id FROM auctions WHERE id = ?').bind(auctionId).first();
  if (!exists) return err('Auction not found', env, 404);

  await env.DB.prepare(
    'INSERT OR IGNORE INTO watchlist (user_id, auction_id) VALUES (?, ?)',
  ).bind(auth.user.sub, auctionId).run();

  await env.DB.prepare('UPDATE auctions SET watch_count = watch_count + 1 WHERE id = ?').bind(auctionId).run();

  return ok({ watching: true }, env);
}

export async function handleRemoveWatch(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const result = await env.DB.prepare(
    'DELETE FROM watchlist WHERE user_id = ? AND auction_id = ?',
  ).bind(auth.user.sub, auctionId).run();

  if (result.meta?.changes && result.meta.changes > 0) {
    await env.DB.prepare('UPDATE auctions SET watch_count = MAX(0, watch_count - 1) WHERE id = ?').bind(auctionId).run();
  }

  return ok({ watching: false }, env);
}

// ─── View count ───────────────────────────────────────

export async function handleIncrementView(_request: Request, env: Env, auctionId: string): Promise<Response> {
  await env.DB.prepare('UPDATE auctions SET view_count = view_count + 1 WHERE id = ?').bind(auctionId).run();
  return ok({ ok: true }, env);
}
