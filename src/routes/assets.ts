// ──────────────────────────────────────────────────────
//  Asset (R2) routes
//
//  GET  /api/assets/*           – serve any R2 object publicly
//  POST /api/assets/auction-images/:auctionId  – upload auction image (auth)
//  DELETE /api/assets/auction-images/:imageId  – delete image (owner/admin)
// ──────────────────────────────────────────────────────

import { ok, err, uuid } from '../lib/response';
import { requireAuth } from '../middleware/auth';
import type { Env } from '../types/env';

const ALLOWED_MIME = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

// ─── Serve R2 object ─────────────────────────────────

export async function handleGetAsset(request: Request, env: Env, key: string): Promise<Response> {
  // Strip leading slash if present
  const cleanKey = key.replace(/^\//, '');
  const object   = await env.BUCKET.get(cleanKey);

  if (!object) {
    return new Response('Not found', { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('ETag', object.httpEtag);

  // 304 handling
  const ifNoneMatch = request.headers.get('If-None-Match');
  if (ifNoneMatch === object.httpEtag) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(object.body, { headers });
}

// ─── Upload auction image ─────────────────────────────

export async function handleUploadAuctionImage(
  request: Request,
  env: Env,
  auctionId: string,
): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  // Verify ownership
  const auction = await env.DB.prepare(
    'SELECT seller_id FROM auctions WHERE id = ?',
  ).bind(auctionId).first<{ seller_id: string }>();

  if (!auction) return err('Auction not found', env, 404);
  if (auction.seller_id !== auth.user.sub && !auth.user.isAdmin) {
    return err('Forbidden', env, 403);
  }

  const contentType = request.headers.get('content-type') || '';
  if (!ALLOWED_MIME.has(contentType)) {
    return err(`Unsupported image type. Allowed: ${[...ALLOWED_MIME].join(', ')}`, env, 400);
  }

  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_IMAGE_BYTES) {
    return err('Image must be under 10 MB', env, 400);
  }

  // Get current image count for position
  const countRow = await env.DB.prepare(
    'SELECT COUNT(*) as count FROM auction_images WHERE auction_id = ?',
  ).bind(auctionId).first<{ count: number }>();
  const position = countRow?.count ?? 0;

  const ext    = contentType.split('/')[1];
  const imgId  = uuid();
  const r2Key  = `auctions/${auctionId}/${imgId}.${ext}`;

  await env.BUCKET.put(r2Key, body, { httpMetadata: { contentType } });
  await env.DB.prepare(
    'INSERT INTO auction_images (id, auction_id, r2_key, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).bind(imgId, auctionId, r2Key, position, new Date().toISOString()).run();

  return ok({ id: imgId, url: `/api/assets/${r2Key}`, position }, env, 201);
}

// ─── Delete auction image ─────────────────────────────

export async function handleDeleteAuctionImage(
  request: Request,
  env: Env,
  imageId: string,
): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const img = await env.DB.prepare(
    `SELECT ai.*, a.seller_id FROM auction_images ai
     JOIN auctions a ON ai.auction_id = a.id WHERE ai.id = ?`,
  ).bind(imageId).first<{ id: string; r2_key: string; auction_id: string; seller_id: string }>();

  if (!img) return err('Image not found', env, 404);
  if (img.seller_id !== auth.user.sub && !auth.user.isAdmin) return err('Forbidden', env, 403);

  await Promise.all([
    env.BUCKET.delete(img.r2_key),
    env.DB.prepare('DELETE FROM auction_images WHERE id = ?').bind(imageId).run(),
  ]);

  return ok({ message: 'Deleted' }, env);
}
