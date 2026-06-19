// ──────────────────────────────────────────────────────
//  Environment bindings (matches wrangler.jsonc)
//  Run `wrangler types` to regenerate worker-configuration.d.ts
// ──────────────────────────────────────────────────────

export interface Env {
  // D1 Database
  DB: D1Database;
  // R2 Bucket
  BUCKET: R2Bucket;
  // Secrets (set via: wrangler secret put <NAME>)
  JWT_SECRET: string;
  ADMIN_SECRET_KEY: string;
  CORS_ORIGIN: string;
  // Optional env var
  ENVIRONMENT?: string;
}
