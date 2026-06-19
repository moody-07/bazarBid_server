// ──────────────────────────────────────────────────────
//  Auth routes
//  POST /api/auth/register
//  POST /api/auth/login
//  POST /api/auth/refresh
//  POST /api/auth/logout
//  GET  /api/auth/me
// ──────────────────────────────────────────────────────

import { hashPassword, verifyPassword } from '../lib/crypto';
import { createAccessToken, createRefreshToken, REFRESH_TOKEN_TTL } from '../lib/jwt';
import { ok, err, uuid } from '../lib/response';
import { requireAuth } from '../middleware/auth';
import type { Env } from '../types/env';
import type { UserRow } from '../types/models';

// ─── Register ─────────────────────────────────────────

export async function handleRegister(request: Request, env: Env): Promise<Response> {
  let body: { name?: string; email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON body', env, 400);
  }

  const { name, email, password } = body;
  if (!name || !email || !password) {
    return err('name, email, and password are required', env, 400);
  }
  if (password.length < 8) {
    return err('Password must be at least 8 characters', env, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return err('Invalid email address', env, 400);
  }

  // Check duplicate
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email.toLowerCase()).first();
  if (existing) return err('Email already registered', env, 409, 'EMAIL_TAKEN');

  const id           = uuid();
  const passwordHash = await hashPassword(password);
  const now          = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(id, name.trim(), email.toLowerCase(), passwordHash, now, now).run();

  // Create tokens
  const accessToken  = await createAccessToken(id, email, name, false, env.JWT_SECRET);
  const refreshToken = await createRefreshToken();
  const expiresAt    = new Date(Date.now() + REFRESH_TOKEN_TTL * 1000).toISOString();

  await env.DB.prepare(
    `INSERT INTO sessions (id, user_id, refresh_token, expires_at) VALUES (?, ?, ?, ?)`,
  ).bind(uuid(), id, refreshToken, expiresAt).run();

  return ok({ accessToken, refreshToken, expiresIn: 900, user: { id, name, email, isAdmin: false } }, env, 201);
}

// ─── Login ────────────────────────────────────────────

export async function handleLogin(request: Request, env: Env): Promise<Response> {
  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON body', env, 400);
  }

  const { email, password } = body;
  if (!email || !password) return err('email and password are required', env, 400);

  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?')
    .bind(email.toLowerCase())
    .first<UserRow>();

  if (!user) return err('Invalid credentials', env, 401, 'INVALID_CREDENTIALS');
  if (user.is_banned) return err('Account banned', env, 403, 'BANNED');

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) return err('Invalid credentials', env, 401, 'INVALID_CREDENTIALS');

  const accessToken  = await createAccessToken(user.id, user.email, user.name, !!user.is_admin, env.JWT_SECRET);
  const refreshToken = await createRefreshToken();
  const expiresAt    = new Date(Date.now() + REFRESH_TOKEN_TTL * 1000).toISOString();

  await env.DB.prepare(
    `INSERT INTO sessions (id, user_id, refresh_token, expires_at) VALUES (?, ?, ?, ?)`,
  ).bind(uuid(), user.id, refreshToken, expiresAt).run();

  return ok({
    accessToken,
    refreshToken,
    expiresIn: 900,
    user: {
      id:      user.id,
      name:    user.name,
      email:   user.email,
      isAdmin: !!user.is_admin,
    },
  }, env);
}

// ─── Refresh ──────────────────────────────────────────

export async function handleRefresh(request: Request, env: Env): Promise<Response> {
  let body: { refreshToken?: string };
  try {
    body = await request.json();
  } catch {
    return err('Invalid JSON body', env, 400);
  }

  const { refreshToken } = body;
  if (!refreshToken) return err('refreshToken is required', env, 400);

  const session = await env.DB.prepare(
    `SELECT s.*, u.name, u.email, u.is_admin, u.is_banned
     FROM sessions s JOIN users u ON s.user_id = u.id
     WHERE s.refresh_token = ? AND s.expires_at > datetime('now')`,
  ).bind(refreshToken).first<{ user_id: string; name: string; email: string; is_admin: number; is_banned: number; id: string }>();

  if (!session) return err('Invalid or expired refresh token', env, 401, 'REFRESH_INVALID');
  if (session.is_banned) return err('Account banned', env, 403, 'BANNED');

  // Rotate the refresh token
  const newRefreshToken = await createRefreshToken();
  const newAccessToken  = await createAccessToken(session.user_id, session.email, session.name, !!session.is_admin, env.JWT_SECRET);
  const expiresAt       = new Date(Date.now() + REFRESH_TOKEN_TTL * 1000).toISOString();

  await env.DB.prepare(
    `UPDATE sessions SET refresh_token = ?, expires_at = ? WHERE id = ?`,
  ).bind(newRefreshToken, expiresAt, session.id).run();

  return ok({ accessToken: newAccessToken, refreshToken: newRefreshToken, expiresIn: 900 }, env);
}

// ─── Logout ───────────────────────────────────────────

export async function handleLogout(request: Request, env: Env): Promise<Response> {
  let body: { refreshToken?: string };
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  if (body.refreshToken) {
    await env.DB.prepare('DELETE FROM sessions WHERE refresh_token = ?').bind(body.refreshToken).run();
  }

  return ok({ message: 'Logged out' }, env);
}

// ─── Me ───────────────────────────────────────────────

export async function handleMe(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const user = await env.DB.prepare(
    `SELECT id, name, email, avatar_key, location, rating, auctions_won, total_bids, is_admin, created_at
     FROM users WHERE id = ?`,
  ).bind(auth.user.sub).first<UserRow>();

  if (!user) return err('User not found', env, 404);

  return ok({
    id:          user.id,
    name:        user.name,
    email:       user.email,
    avatarUrl:   user.avatar_key ? `/api/assets/${user.avatar_key}` : null,
    location:    user.location,
    rating:      user.rating,
    auctionsWon: user.auctions_won,
    totalBids:   user.total_bids,
    isAdmin:     !!user.is_admin,
    memberSince: user.created_at,
  }, env);
}
