// ──────────────────────────────────────────────────────
//  Password hashing using PBKDF2 (Web Crypto, Workers-safe)
//  bcrypt is NOT available on Workers – we use PBKDF2 instead.
// ──────────────────────────────────────────────────────

const ITERATIONS = 100_000;
const KEY_LEN    = 32;  // bytes
const HASH_ALG   = 'SHA-256';
const SEPARATOR  = ':';

export async function hashPassword(password: string): Promise<string> {
  const enc   = new TextEncoder();
  const salt  = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: HASH_ALG },
    keyMaterial,
    KEY_LEN * 8,
  );
  const saltHex = [...salt].map((b) => b.toString(16).padStart(2, '0')).join('');
  const hashHex = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2${SEPARATOR}${ITERATIONS}${SEPARATOR}${saltHex}${SEPARATOR}${hashHex}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split(SEPARATOR);
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;

    const iterations = parseInt(parts[1], 10);
    const saltHex    = parts[2];
    const storedHash = parts[3];

    const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
    const enc  = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: HASH_ALG },
      keyMaterial,
      KEY_LEN * 8,
    );
    const hashHex = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');

    // Constant-time comparison via HMAC
    return timingSafeEqual(hashHex, storedHash);
  } catch {
    return false;
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
