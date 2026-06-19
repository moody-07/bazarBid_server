// ──────────────────────────────────────────────────────
//  Admin routes (require JWT admin role)
//
//  GET    /api/admin/users               – list all users
//  GET    /api/admin/users/:id           – user detail
//  PATCH  /api/admin/users/:id/ban       – ban / unban user
//  PATCH  /api/admin/users/:id/admin     – promote / demote admin
//  DELETE /api/admin/users/:id           – delete user
//  GET    /api/admin/auctions            – all auctions (any status)
//  PATCH  /api/admin/auctions/:id/feature – toggle featured
//  PATCH  /api/admin/auctions/:id/status  – force-set status
//  DELETE /api/admin/auctions/:id         – hard delete
//  GET    /api/admin/badges               – list badges
//  POST   /api/admin/badges               – create badge
//  DELETE /api/admin/badges/:id           – delete badge
//  GET    /api/admin/stats                – platform stats
// ──────────────────────────────────────────────────────

import { ok, err, uuid, parsePagination } from '../lib/response';
import { requireAdmin } from '../middleware/auth';
import type { Env } from '../types/env';
import type { UserRow, BadgeRow } from '../types/models';

// ─── Users ────────────────────────────────────────────

export async function handleAdminListUsers(request: Request, env: Env): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const url    = new URL(request.url);
  const { limit, offset, page } = parsePagination(url);
  const search = url.searchParams.get('q');

  const where  = search ? `WHERE name LIKE ? OR email LIKE ?` : '';
  const binds  = search ? [`%${search}%`, `%${search}%`] : [];

  const [countRow, rows] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) as total FROM users ${where}`).bind(...binds).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT id, name, email, location, rating, auctions_won, total_bids, is_admin, is_banned, created_at
       FROM users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    ).bind(...binds, limit, offset).all<Omit<UserRow, 'password_hash' | 'avatar_key' | 'updated_at'>>(),
  ]);

  return ok({ data: rows.results ?? [], total: countRow?.total ?? 0, page, limit, hasMore: offset + limit < (countRow?.total ?? 0) }, env);
}

export async function handleAdminGetUser(request: Request, env: Env, userId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const user = await env.DB.prepare(
    'SELECT id, name, email, location, rating, auctions_won, total_bids, is_admin, is_banned, created_at FROM users WHERE id = ?',
  ).bind(userId).first();

  if (!user) return err('User not found', env, 404);
  return ok(user, env);
}

export async function handleAdminBanUser(request: Request, env: Env, userId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  let body: { banned?: boolean };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON', env, 400);
  }

  const banned = body.banned !== false ? 1 : 0;
  await env.DB.prepare('UPDATE users SET is_banned = ?, updated_at = ? WHERE id = ?')
    .bind(banned, new Date().toISOString(), userId).run();

  // Revoke all sessions if banning
  if (banned) {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
  }

  return ok({ banned: !!banned }, env);
}

export async function handleAdminSetAdmin(request: Request, env: Env, userId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  let body: { isAdmin?: boolean };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON', env, 400);
  }

  const isAdmin = body.isAdmin ? 1 : 0;
  await env.DB.prepare('UPDATE users SET is_admin = ?, updated_at = ? WHERE id = ?')
    .bind(isAdmin, new Date().toISOString(), userId).run();

  return ok({ isAdmin: !!isAdmin }, env);
}

export async function handleAdminDeleteUser(request: Request, env: Env, userId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  if (userId === auth.user.sub) return err('Cannot delete yourself', env, 400);

  await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
  return ok({ message: 'User deleted' }, env);
}

// ─── Auctions ─────────────────────────────────────────

export async function handleAdminListAuctions(request: Request, env: Env): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const url    = new URL(request.url);
  const { limit, offset, page } = parsePagination(url);
  const status = url.searchParams.get('status');

  const where = status ? 'WHERE status = ?' : '';
  const binds = status ? [status] : [];

  const [countRow, rows] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) as total FROM auctions ${where}`).bind(...binds).first<{ total: number }>(),
    env.DB.prepare(
      `SELECT id, title, category, status, current_bid, bidder_count, seller_id, featured, created_at, end_time
       FROM auctions ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    ).bind(...binds, limit, offset).all(),
  ]);

  return ok({ data: rows.results ?? [], total: countRow?.total ?? 0, page, limit, hasMore: offset + limit < (countRow?.total ?? 0) }, env);
}

export async function handleAdminFeatureAuction(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  let body: { featured?: boolean };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON', env, 400);
  }

  const featured = body.featured ? 1 : 0;
  await env.DB.prepare('UPDATE auctions SET featured = ?, updated_at = ? WHERE id = ?')
    .bind(featured, new Date().toISOString(), auctionId).run();

  return ok({ featured: !!featured }, env);
}

export async function handleAdminSetAuctionStatus(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  let body: { status?: string };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON', env, 400);
  }

  const allowed = ['upcoming', 'live', 'ending_soon', 'ended'];
  if (!body.status || !allowed.includes(body.status)) {
    return err(`status must be one of: ${allowed.join(', ')}`, env, 400);
  }

  await env.DB.prepare('UPDATE auctions SET status = ?, updated_at = ? WHERE id = ?')
    .bind(body.status, new Date().toISOString(), auctionId).run();

  // If ended, mark winner
  if (body.status === 'ended') {
    const winner = await env.DB.prepare(
      'SELECT bidder_id FROM bids WHERE auction_id = ? AND is_highest = 1 LIMIT 1',
    ).bind(auctionId).first<{ bidder_id: string }>();

    if (winner) {
      const auction = await env.DB.prepare('SELECT title FROM auctions WHERE id = ?').bind(auctionId).first<{ title: string }>();
      await env.DB.prepare('UPDATE users SET auctions_won = auctions_won + 1 WHERE id = ?').bind(winner.bidder_id).run();
      await env.DB.prepare(
        `INSERT INTO notifications (id, user_id, type, title, message, auction_id, created_at)
         VALUES (?, ?, 'won', 'Congratulations! You won!', ?, ?, ?)`,
      ).bind(uuid(), winner.bidder_id, `You won the auction for "${auction?.title}"`, auctionId, new Date().toISOString()).run();
    }
  }

  return ok({ status: body.status }, env);
}

export async function handleAdminDeleteAuction(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  await env.DB.prepare('DELETE FROM auctions WHERE id = ?').bind(auctionId).run();
  return ok({ message: 'Auction deleted' }, env);
}

// ─── Badges ───────────────────────────────────────────

export async function handleAdminListBadges(request: Request, env: Env): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const rows = await env.DB.prepare('SELECT * FROM custom_badges ORDER BY created_at DESC').all<BadgeRow>();
  return ok(rows.results ?? [], env);
}

export async function handleAdminCreateBadge(request: Request, env: Env): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  let body: { name?: string; icon?: string; description?: string };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON', env, 400);
  }

  if (!body.name || !body.icon) return err('name and icon are required', env, 400);

  const id  = uuid();
  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO custom_badges (id, name, icon, description, created_at) VALUES (?, ?, ?, ?, ?)',
  ).bind(id, body.name, body.icon, body.description ?? '', now).run();

  return ok({ id, name: body.name, icon: body.icon, description: body.description ?? '', created_at: now }, env, 201);
}

export async function handleAdminDeleteBadge(request: Request, env: Env, badgeId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  await env.DB.prepare('DELETE FROM custom_badges WHERE id = ?').bind(badgeId).run();
  return ok({ message: 'Badge deleted' }, env);
}

// ─── Assign/remove badge from auction ────────────────

export async function handleAdminAssignBadge(request: Request, env: Env, auctionId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  let body: { badgeId?: string };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON', env, 400);
  }

  if (!body.badgeId) return err('badgeId is required', env, 400);

  await env.DB.prepare(
    'INSERT OR IGNORE INTO auction_badges (auction_id, badge_id) VALUES (?, ?)',
  ).bind(auctionId, body.badgeId).run();

  return ok({ ok: true }, env);
}

export async function handleAdminRemoveBadge(request: Request, env: Env, auctionId: string, badgeId: string): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  await env.DB.prepare(
    'DELETE FROM auction_badges WHERE auction_id = ? AND badge_id = ?',
  ).bind(auctionId, badgeId).run();

  return ok({ ok: true }, env);
}

// ─── Stats ────────────────────────────────────────────

export async function handleAdminStats(request: Request, env: Env): Promise<Response> {
  const auth = await requireAdmin(request, env);
  if (auth instanceof Response) return auth;

  const [users, auctions, bids, revenue] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) as total, SUM(is_banned) as banned FROM users').first<{ total: number; banned: number }>(),
    env.DB.prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status = 'live' THEN 1 ELSE 0 END) as live,
              SUM(CASE WHEN status = 'upcoming' THEN 1 ELSE 0 END) as upcoming,
              SUM(CASE WHEN status = 'ended' THEN 1 ELSE 0 END) as ended
       FROM auctions`,
    ).first<{ total: number; live: number; upcoming: number; ended: number }>(),
    env.DB.prepare('SELECT COUNT(*) as total FROM bids').first<{ total: number }>(),
    env.DB.prepare(
      `SELECT SUM(current_bid) as total FROM auctions WHERE status = 'ended'`,
    ).first<{ total: number }>(),
  ]);

  return ok({
    users: {
      total:  users?.total ?? 0,
      banned: users?.banned ?? 0,
    },
    auctions: {
      total:    auctions?.total ?? 0,
      live:     auctions?.live ?? 0,
      upcoming: auctions?.upcoming ?? 0,
      ended:    auctions?.ended ?? 0,
    },
    bids: {
      total: bids?.total ?? 0,
    },
    revenue: {
      totalGMV: revenue?.total ?? 0,
    },
  }, env);
}
