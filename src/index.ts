// ══════════════════════════════════════════════════════
//  Liquid Glass Auction – Cloudflare Worker Entry Point
//  Hosted on: Cloudflare Workers + D1 + R2
// ══════════════════════════════════════════════════════

import { preflight, err } from './lib/response';
import type { Env } from './types/env';

// ─── Route handlers ───────────────────────────────────
import { handleRegister, handleLogin, handleRefresh, handleLogout, handleMe } from './routes/auth';
import {
  handleListAuctions, handleGetAuction,
  handleCreateAuction, handleUpdateAuction, handleDeleteAuction,
  handleGetBids, handlePlaceBid,
  handleWatchlistStatus, handleAddWatch, handleRemoveWatch,
  handleIncrementView,
} from './routes/auctions';
import {
  handleGetWatchlist, handleGetMyBids, handleGetMyAuctions,
  handleGetNotifications, handleMarkNotificationRead, handleMarkAllRead,
  handleUpdateProfile, handleUploadAvatar,
} from './routes/users';
import {
  handleGetAsset, handleUploadAuctionImage, handleDeleteAuctionImage,
} from './routes/assets';
import {
  handleAdminListUsers, handleAdminGetUser, handleAdminBanUser,
  handleAdminSetAdmin, handleAdminDeleteUser,
  handleAdminListAuctions, handleAdminFeatureAuction, handleAdminSetAuctionStatus, handleAdminDeleteAuction,
  handleAdminListBadges, handleAdminCreateBadge, handleAdminDeleteBadge,
  handleAdminAssignBadge, handleAdminRemoveBadge,
  handleAdminStats,
} from './routes/admin';

// ──────────────────────────────────────────────────────
//  Router
// ──────────────────────────────────────────────────────

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url    = new URL(request.url);
    const method = request.method.toUpperCase();
    const path   = url.pathname;

    // ── CORS preflight ────────────────────────────────
    if (method === 'OPTIONS') return preflight(env);

    // ── Health check ──────────────────────────────────
    if (path === '/api/health') {
      return new Response(JSON.stringify({ status: 'ok', ts: Date.now() }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    try {
      // ── Auth ────────────────────────────────────────
      if (path === '/api/auth/register' && method === 'POST')  return handleRegister(request, env);
      if (path === '/api/auth/login'    && method === 'POST')  return handleLogin(request, env);
      if (path === '/api/auth/refresh'  && method === 'POST')  return handleRefresh(request, env);
      if (path === '/api/auth/logout'   && method === 'POST')  return handleLogout(request, env);
      if (path === '/api/auth/me'       && method === 'GET')   return handleMe(request, env);

      // ── Auctions ────────────────────────────────────
      if (path === '/api/auctions' && method === 'GET')    return handleListAuctions(request, env);
      if (path === '/api/auctions' && method === 'POST')   return handleCreateAuction(request, env);

      // /api/auctions/:id
      const auctionMatch = path.match(/^\/api\/auctions\/([^/]+)$/);
      if (auctionMatch) {
        const auctionId = auctionMatch[1];
        if (method === 'GET')    return handleGetAuction(request, env, auctionId);
        if (method === 'PUT')    return handleUpdateAuction(request, env, auctionId);
        if (method === 'PATCH')  return handleUpdateAuction(request, env, auctionId);
        if (method === 'DELETE') return handleDeleteAuction(request, env, auctionId);
      }

      // /api/auctions/:id/bids
      const bidsMatch = path.match(/^\/api\/auctions\/([^/]+)\/bids$/);
      if (bidsMatch) {
        const auctionId = bidsMatch[1];
        if (method === 'GET')  return handleGetBids(request, env, auctionId);
        if (method === 'POST') return handlePlaceBid(request, env, auctionId);
      }

      // /api/auctions/:id/watch
      const watchMatch = path.match(/^\/api\/auctions\/([^/]+)\/watch$/);
      if (watchMatch) {
        const auctionId = watchMatch[1];
        if (method === 'GET')    return handleWatchlistStatus(request, env, auctionId);
        if (method === 'POST')   return handleAddWatch(request, env, auctionId);
        if (method === 'DELETE') return handleRemoveWatch(request, env, auctionId);
      }

      // /api/auctions/:id/view
      const viewMatch = path.match(/^\/api\/auctions\/([^/]+)\/view$/);
      if (viewMatch && method === 'POST') return handleIncrementView(request, env, viewMatch[1]);

      // ── Users (me) ──────────────────────────────────
      if (path === '/api/users/me'               && method === 'PATCH') return handleUpdateProfile(request, env);
      if (path === '/api/users/me/avatar'         && method === 'POST')  return handleUploadAvatar(request, env);
      if (path === '/api/users/me/watchlist'      && method === 'GET')   return handleGetWatchlist(request, env);
      if (path === '/api/users/me/bids'           && method === 'GET')   return handleGetMyBids(request, env);
      if (path === '/api/users/me/auctions'       && method === 'GET')   return handleGetMyAuctions(request, env);
      if (path === '/api/users/me/notifications'  && method === 'GET')   return handleGetNotifications(request, env);
      if (path === '/api/users/me/notifications/read-all' && method === 'POST') return handleMarkAllRead(request, env);

      // /api/users/me/notifications/:id/read
      const notifMatch = path.match(/^\/api\/users\/me\/notifications\/([^/]+)\/read$/);
      if (notifMatch && method === 'PATCH') return handleMarkNotificationRead(request, env, notifMatch[1]);

      // ── Assets (R2) ─────────────────────────────────
      // /api/assets/auction-images/:auctionId  (upload)
      const uploadImgMatch = path.match(/^\/api\/assets\/auction-images\/([^/]+)$/);
      if (uploadImgMatch) {
        if (method === 'POST') return handleUploadAuctionImage(request, env, uploadImgMatch[1]);
      }

      // /api/assets/images/:imageId  (delete)
      const deleteImgMatch = path.match(/^\/api\/assets\/images\/([^/]+)$/);
      if (deleteImgMatch && method === 'DELETE') return handleDeleteAuctionImage(request, env, deleteImgMatch[1]);

      // /api/assets/*  (serve from R2)
      if (path.startsWith('/api/assets/') && method === 'GET') {
        const key = path.slice('/api/assets/'.length);
        return handleGetAsset(request, env, key);
      }

      // ── Admin ────────────────────────────────────────
      if (path === '/api/admin/stats'     && method === 'GET')  return handleAdminStats(request, env);

      if (path === '/api/admin/users'     && method === 'GET')  return handleAdminListUsers(request, env);

      const adminUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (adminUserMatch) {
        const userId = adminUserMatch[1];
        if (method === 'GET')    return handleAdminGetUser(request, env, userId);
        if (method === 'DELETE') return handleAdminDeleteUser(request, env, userId);
      }
      const adminBanMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/ban$/);
      if (adminBanMatch && method === 'PATCH') return handleAdminBanUser(request, env, adminBanMatch[1]);

      const adminAdminMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/admin$/);
      if (adminAdminMatch && method === 'PATCH') return handleAdminSetAdmin(request, env, adminAdminMatch[1]);

      if (path === '/api/admin/auctions'  && method === 'GET')  return handleAdminListAuctions(request, env);

      const adminAucMatch = path.match(/^\/api\/admin\/auctions\/([^/]+)$/);
      if (adminAucMatch && method === 'DELETE') return handleAdminDeleteAuction(request, env, adminAucMatch[1]);

      const adminFeatMatch = path.match(/^\/api\/admin\/auctions\/([^/]+)\/feature$/);
      if (adminFeatMatch && method === 'PATCH') return handleAdminFeatureAuction(request, env, adminFeatMatch[1]);

      const adminStatusMatch = path.match(/^\/api\/admin\/auctions\/([^/]+)\/status$/);
      if (adminStatusMatch && method === 'PATCH') return handleAdminSetAuctionStatus(request, env, adminStatusMatch[1]);

      const adminBadgeAucMatch = path.match(/^\/api\/admin\/auctions\/([^/]+)\/badges$/);
      if (adminBadgeAucMatch) {
        if (method === 'POST') return handleAdminAssignBadge(request, env, adminBadgeAucMatch[1]);
      }
      const adminBadgeAucRemove = path.match(/^\/api\/admin\/auctions\/([^/]+)\/badges\/([^/]+)$/);
      if (adminBadgeAucRemove && method === 'DELETE') {
        return handleAdminRemoveBadge(request, env, adminBadgeAucRemove[1], adminBadgeAucRemove[2]);
      }

      if (path === '/api/admin/badges'    && method === 'GET')  return handleAdminListBadges(request, env);
      if (path === '/api/admin/badges'    && method === 'POST') return handleAdminCreateBadge(request, env);

      const adminBadgeMatch = path.match(/^\/api\/admin\/badges\/([^/]+)$/);
      if (adminBadgeMatch && method === 'DELETE') return handleAdminDeleteBadge(request, env, adminBadgeMatch[1]);

      // ── 404 ─────────────────────────────────────────
      return err(`Route not found: ${method} ${path}`, env, 404, 'NOT_FOUND');
    } catch (e) {
      console.error('Unhandled error:', e);
      return err('Internal server error', env, 500, 'INTERNAL_ERROR');
    }
  },

  // ── Scheduled handler (cron) ──────────────────────
  // Updates auction statuses automatically.
  // Add cron trigger: "*/5 * * * *" in wrangler.jsonc
  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    const now = new Date().toISOString();

    // Mark upcoming → live
    await env.DB.prepare(
      `UPDATE auctions SET status = 'live', updated_at = ?
       WHERE status = 'upcoming' AND start_time <= ?`,
    ).bind(now, now).run();

    // Mark live → ending_soon (within 10 minutes)
    const tenMinsLater = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await env.DB.prepare(
      `UPDATE auctions SET status = 'ending_soon', updated_at = ?
       WHERE status = 'live' AND end_time <= ?`,
    ).bind(now, tenMinsLater).run();

    // Mark ending_soon / live → ended
    await env.DB.prepare(
      `UPDATE auctions SET status = 'ended', updated_at = ?
       WHERE status IN ('live', 'ending_soon') AND end_time <= ?`,
    ).bind(now, now).run();

    // Notify winners for newly ended auctions
    const ended = await env.DB.prepare(
      `SELECT a.id, a.title FROM auctions a
       WHERE a.status = 'ended' AND a.updated_at >= datetime(?, '-5 minutes')`,
    ).bind(now).all<{ id: string; title: string }>();

    for (const auction of ended.results ?? []) {
      const winner = await env.DB.prepare(
        'SELECT bidder_id FROM bids WHERE auction_id = ? AND is_highest = 1 LIMIT 1',
      ).bind(auction.id).first<{ bidder_id: string }>();

      if (winner) {
        const existing = await env.DB.prepare(
          `SELECT id FROM notifications WHERE user_id = ? AND auction_id = ? AND type = 'won' LIMIT 1`,
        ).bind(winner.bidder_id, auction.id).first();

        if (!existing) {
          await env.DB.prepare(
            `INSERT INTO notifications (id, user_id, type, title, message, auction_id, created_at)
             VALUES (?, ?, 'won', 'You won!', ?, ?, ?)`,
          ).bind(
            crypto.randomUUID(),
            winner.bidder_id,
            `Congratulations! You won the auction for "${auction.title}"`,
            auction.id,
            now,
          ).run();

          await env.DB.prepare('UPDATE users SET auctions_won = auctions_won + 1 WHERE id = ?')
            .bind(winner.bidder_id).run();
        }
      }
    }

    console.log(`[cron] Auction status sync complete at ${now}`);
  },
} satisfies ExportedHandler<Env>;
