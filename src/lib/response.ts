// ──────────────────────────────────────────────────────
//  CORS + response helpers
// ──────────────────────────────────────────────────────

import type { Env } from '../types/env';

export function corsHeaders(env: Env): Record<string, string> {
  const origin = env.CORS_ORIGIN || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
    'Access-Control-Max-Age': '86400',
  };
}

export function ok<T>(data: T, env: Env, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(env),
    },
  });
}

export function err(message: string, env: Env, status = 400, code?: string): Response {
  return new Response(JSON.stringify({ error: message, ...(code ? { code } : {}) }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(env),
    },
  });
}

export function preflight(env: Env): Response {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(env),
  });
}

// ─── UUID v4 (Web Crypto) ─────────────────────────────

export function uuid(): string {
  return crypto.randomUUID();
}

// ─── Pagination helper ────────────────────────────────

export function parsePagination(url: URL): { page: number; limit: number; offset: number } {
  const page  = Math.max(1, parseInt(url.searchParams.get('page')  || '1',  10));
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '20', 10)));
  return { page, limit, offset: (page - 1) * limit };
}
