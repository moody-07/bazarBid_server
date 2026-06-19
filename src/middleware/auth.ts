// ──────────────────────────────────────────────────────
//  Auth middleware
//  Extracts + verifies JWT from Authorization header.
//  Attaches user to request context.
// ──────────────────────────────────────────────────────

import { verifyAccessToken } from '../lib/jwt';
import { err } from '../lib/response';
import type { Env } from '../types/env';
import type { JWTPayload } from '../types/models';

export interface AuthenticatedRequest extends Request {
  user: JWTPayload;
}

export async function requireAuth(
  request: Request,
  env: Env,
): Promise<{ user: JWTPayload } | Response> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return err('Missing or invalid Authorization header', env, 401, 'UNAUTHORIZED');
  }

  const token   = authHeader.slice(7);
  const payload = await verifyAccessToken(token, env.JWT_SECRET);

  if (!payload) {
    return err('Token expired or invalid', env, 401, 'TOKEN_INVALID');
  }

  return { user: payload };
}

export async function requireAdmin(
  request: Request,
  env: Env,
): Promise<{ user: JWTPayload } | Response> {
  const result = await requireAuth(request, env);
  if (result instanceof Response) return result;

  if (!result.user.isAdmin) {
    return err('Admin access required', env, 403, 'FORBIDDEN');
  }

  return result;
}

/** Check X-Admin-Key header (used for bootstrapping, e.g. creating first admin) */
export function requireAdminKey(request: Request, env: Env): boolean {
  const key = request.headers.get('X-Admin-Key');
  return key === env.ADMIN_SECRET_KEY;
}
