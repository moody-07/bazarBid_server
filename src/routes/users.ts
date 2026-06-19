// ──────────────────────────────────────────────────────
//  User routes
//
//  GET   /api/users/me/watchlist       – user's watchlist
//  GET   /api/users/me/bids            – user's bid history
//  GET   /api/users/me/auctions        – user's listed auctions
//  GET   /api/users/me/notifications   – user notifications
//  PATCH /api/users/me/notifications/:id/read
//  POST  /api/users/me/notifications/read-all
//  PATCH /api/users/me                 – update profile
//  POST  /api/users/me/avatar          – upload avatar to R2
// ──────────────────────────────────────────────────────

import { ok, err, parsePagination } from '../lib/response';
import { requireAuth } from '../middleware/auth';
import type { Env } from '../types/env';
import type { NotificationRow } from '../types/models';

// ─── Watchlist ────────────────────────────────────────

export async function handleGetWatchlist(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const { limit, offset, page } = parsePagination(new URL(request.url));

  const [countRow, rows] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) as total FROM watchlist WHERE user_id = ?').bind(auth.user.sub).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT a.id, a.title, a.current_bid, a.end_time, a.status, a.bidder_count,
              ai.r2_key as image_key
       FROM watchlist w
       JOIN auctions a ON w.auction_id = a.id
       LEFT JOIN auction_images ai ON ai.auction_id = a.id AND ai.position = 0
       WHERE w.user_id = ?
       ORDER BY w.added_at DESC LIMIT ? OFFSET ?`,
    ).bind(auth.user.sub, limit, offset).all<{ id: string; title: string; current_bid: number; end_time: string; status: string; bidder_count: number; image_key: string | null }>(),
  ]);

  const items = (rows.results ?? []).map((r) => ({
    id:          r.id,
    title:       r.title,
    currentBid:  r.current_bid,
    endTime:     r.end_time,
    status:      r.status,
    bidderCount: r.bidder_count,
    imageUrl:    r.image_key ? `/api/assets/${r.image_key}` : null,
  }));

  return ok({ data: items, total: countRow?.total ?? 0, page, limit, hasMore: offset + limit < (countRow?.total ?? 0) }, env);
}

// ─── My Bids ──────────────────────────────────────────

export async function handleGetMyBids(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const { limit, offset, page } = parsePagination(new URL(request.url));

  const [countRow, rows] = await Promise.all([
    env.DB.prepare('SELECT COUNT(DISTINCT auction_id) as total FROM bids WHERE bidder_id = ?').bind(auth.user.sub).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT b.id, b.amount, b.is_highest, b.created_at,
              a.id as auction_id, a.title, a.current_bid, a.end_time, a.status,
              ai.r2_key as image_key
       FROM bids b
       JOIN auctions a ON b.auction_id = a.id
       LEFT JOIN auction_images ai ON ai.auction_id = a.id AND ai.position = 0
       WHERE b.bidder_id = ?
       ORDER BY b.created_at DESC LIMIT ? OFFSET ?`,
    ).bind(auth.user.sub, limit, offset).all<{
      id: string; amount: number; is_highest: number; created_at: string;
      auction_id: string; title: string; current_bid: number; end_time: string; status: string; image_key: string | null;
    }>(),
  ]);

  const bids = (rows.results ?? []).map((b) => ({
    bidId:      b.id,
    amount:     b.amount,
    isHighest:  !!b.is_highest,
    placedAt:   b.created_at,
    auction: {
      id:         b.auction_id,
      title:      b.title,
      currentBid: b.current_bid,
      endTime:    b.end_time,
      status:     b.status,
      imageUrl:   b.image_key ? `/api/assets/${b.image_key}` : null,
    },
  }));

  return ok({ data: bids, total: countRow?.total ?? 0, page, limit, hasMore: offset + limit < (countRow?.total ?? 0) }, env);
}

// ─── My listed auctions ───────────────────────────────

export async function handleGetMyAuctions(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const { limit, offset, page } = parsePagination(new URL(request.url));

  const [countRow, rows] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) as total FROM auctions WHERE seller_id = ?').bind(auth.user.sub).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT a.id, a.title, a.current_bid, a.end_time, a.status, a.bidder_count, a.view_count,
              ai.r2_key as image_key
       FROM auctions a
       LEFT JOIN auction_images ai ON ai.auction_id = a.id AND ai.position = 0
       WHERE a.seller_id = ?
       ORDER BY a.created_at DESC LIMIT ? OFFSET ?`,
    ).bind(auth.user.sub, limit, offset).all<{
      id: string; title: string; current_bid: number; end_time: string; status: string;
      bidder_count: number; view_count: number; image_key: string | null;
    }>(),
  ]);

  const auctions = (rows.results ?? []).map((a) => ({
    id:          a.id,
    title:       a.title,
    currentBid:  a.current_bid,
    endTime:     a.end_time,
    status:      a.status,
    bidderCount: a.bidder_count,
    viewCount:   a.view_count,
    imageUrl:    a.image_key ? `/api/assets/${a.image_key}` : null,
  }));

  return ok({ data: auctions, total: countRow?.total ?? 0, page, limit, hasMore: offset + limit < (countRow?.total ?? 0) }, env);
}

// ─── Notifications ────────────────────────────────────

export async function handleGetNotifications(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const { limit, offset, page } = parsePagination(new URL(request.url));

  const [countRow, rows] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) as total FROM notifications WHERE user_id = ?').bind(auth.user.sub).first<{ total: number }>(),
    env.DB.prepare(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
    ).bind(auth.user.sub, limit, offset).all<NotificationRow>(),
  ]);

  const notifs = (rows.results ?? []).map((n) => ({
    id:        n.id,
    type:      n.type,
    title:     n.title,
    message:   n.message,
    auctionId: n.auction_id,
    read:      !!n.is_read,
    timestamp: n.created_at,
  }));

  return ok({ data: notifs, total: countRow?.total ?? 0, page, limit, hasMore: offset + limit < (countRow?.total ?? 0) }, env);
}

export async function handleMarkNotificationRead(request: Request, env: Env, notifId: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  await env.DB.prepare(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
  ).bind(notifId, auth.user.sub).run();

  return ok({ ok: true }, env);
}

export async function handleMarkAllRead(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').bind(auth.user.sub).run();
  return ok({ ok: true }, env);
}

// ─── Update profile ───────────────────────────────────

export async function handleUpdateProfile(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  let body: { name?: string; location?: string };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON body', env, 400);
  }

  const updates: string[] = [];
  const vals: unknown[]   = [];

  if (body.name)     { updates.push('name = ?');     vals.push(body.name.trim()); }
  if (body.location) { updates.push('location = ?'); vals.push(body.location.trim()); }

  if (updates.length === 0) return err('Nothing to update', env, 400);

  updates.push('updated_at = ?');
  vals.push(new Date().toISOString(), auth.user.sub);

  await env.DB.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).bind(...vals).run();
  return ok({ ok: true }, env);
}

// ─── Avatar upload to R2 ──────────────────────────────

export async function handleUploadAvatar(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    return err('Only image files are allowed', env, 400);
  }

  const ext    = contentType.split('/')[1].replace('jpeg', 'jpg');
  const r2Key  = `avatars/${auth.user.sub}.${ext}`;
  const body   = await request.arrayBuffer();

  if (body.byteLength > 5 * 1024 * 1024) {
    return err('Avatar must be under 5 MB', env, 400);
  }

  await env.BUCKET.put(r2Key, body, { httpMetadata: { contentType } });
  await env.DB.prepare('UPDATE users SET avatar_key = ?, updated_at = ? WHERE id = ?')
    .bind(r2Key, new Date().toISOString(), auth.user.sub).run();

  return ok({ avatarUrl: `/api/assets/${r2Key}` }, env);
}
