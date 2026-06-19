// ──────────────────────────────────────────────────────
//  JWT utilities using Web Crypto API (no Node dependencies)
// ──────────────────────────────────────────────────────

import type { JWTPayload } from '../types/models';

const ALG = { name: 'HMAC', hash: 'SHA-256' };
const ACCESS_TOKEN_TTL  = 15 * 60;           // 15 minutes
const REFRESH_TOKEN_TTL = 7  * 24 * 60 * 60; // 7 days

// ─── Base64URL helpers ────────────────────────────────

function base64UrlEncode(data: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(data)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const binary  = atob(padded);
  return new Uint8Array([...binary].map((c) => c.charCodeAt(0)));
}

// ─── Key derivation ───────────────────────────────────

async function importKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey('raw', enc.encode(secret), ALG, false, [
    'sign',
    'verify',
  ]);
}

// ─── Sign / Verify ────────────────────────────────────

async function sign(payload: object, secret: string): Promise<string> {
  const key = await importKey(secret);
  const enc  = new TextEncoder();
  const header  = base64UrlEncode(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).buffer as ArrayBuffer);
  const body    = base64UrlEncode(enc.encode(JSON.stringify(payload)).buffer as ArrayBuffer);
  const sigInput = enc.encode(`${header}.${body}`);
  const sig      = await crypto.subtle.sign(ALG, key, sigInput);
  return `${header}.${body}.${base64UrlEncode(sig)}`;
}

async function verify(token: string, secret: string): Promise<JWTPayload | null> {
  try {
    const [header, body, sigB64] = token.split('.');
    if (!header || !body || !sigB64) return null;

    const key     = await importKey(secret);
    const enc     = new TextEncoder();
    const sigInput = enc.encode(`${header}.${body}`);
    const sig      = base64UrlDecode(sigB64);

    const valid = await crypto.subtle.verify(ALG, key, sig, sigInput);
    if (!valid) return null;

    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(body))) as JWTPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;

    return payload;
  } catch {
    return null;
  }
}

// ─── Public helpers ───────────────────────────────────

export async function createAccessToken(
  userId: string,
  email: string,
  name: string,
  isAdmin: boolean,
  secret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    { sub: userId, email, name, isAdmin, iat: now, exp: now + ACCESS_TOKEN_TTL },
    secret,
  );
}

export async function createRefreshToken(): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(48));
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, '');
}

export async function verifyAccessToken(
  token: string,
  secret: string,
): Promise<JWTPayload | null> {
  return verify(token, secret);
}

export { REFRESH_TOKEN_TTL, ACCESS_TOKEN_TTL };
