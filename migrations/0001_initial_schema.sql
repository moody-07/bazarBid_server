-- ══════════════════════════════════════════════════════
--  Migration 0001 – Initial Schema
--  Liquid Glass Auction Platform – D1 (SQLite)
-- ══════════════════════════════════════════════════════

PRAGMA foreign_keys = ON;

-- ─── Users ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,          -- UUID
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  avatar_key    TEXT,                       -- R2 object key
  location      TEXT DEFAULT '',
  rating        REAL DEFAULT 5.0,
  auctions_won  INTEGER DEFAULT 0,
  total_bids    INTEGER DEFAULT 0,
  is_admin      INTEGER DEFAULT 0,         -- 0 = user, 1 = admin
  is_banned     INTEGER DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Sessions (JWT refresh tokens) ───────────────────
CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,          -- UUID
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token TEXT NOT NULL UNIQUE,
  expires_at    TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Auctions ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS auctions (
  id                         TEXT PRIMARY KEY,
  seller_id                  TEXT NOT NULL REFERENCES users(id),
  title                      TEXT NOT NULL,
  description                TEXT NOT NULL DEFAULT '',
  category                   TEXT NOT NULL,
  condition                  TEXT NOT NULL DEFAULT 'used',
  location                   TEXT DEFAULT '',
  amazon_price               REAL,
  amazon_url                 TEXT,
  website_price              REAL,
  website_url                TEXT,
  reserve_price              REAL,
  starting_bid               REAL NOT NULL,
  bid_increment              REAL NOT NULL DEFAULT 1.0,
  current_bid                REAL NOT NULL DEFAULT 0,
  bidder_count               INTEGER DEFAULT 0,
  watch_count                INTEGER DEFAULT 0,
  view_count                 INTEGER DEFAULT 0,
  status                     TEXT NOT NULL DEFAULT 'upcoming', -- upcoming|live|ending_soon|ended
  featured                   INTEGER DEFAULT 0,
  has_free_shipping          INTEGER DEFAULT 0,
  has_authenticity_guarantee INTEGER DEFAULT 0,
  has_easy_returns           INTEGER DEFAULT 0,
  condition_details          TEXT,
  start_time                 TEXT NOT NULL,
  end_time                   TEXT NOT NULL,
  created_at                 TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at                 TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Auction Images (R2 keys) ─────────────────────────
CREATE TABLE IF NOT EXISTS auction_images (
  id          TEXT PRIMARY KEY,
  auction_id  TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  r2_key      TEXT NOT NULL,               -- R2 object key for the image
  position    INTEGER NOT NULL DEFAULT 0,  -- display order
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Bids ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bids (
  id          TEXT PRIMARY KEY,
  auction_id  TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  bidder_id   TEXT NOT NULL REFERENCES users(id),
  amount      REAL NOT NULL,
  is_highest  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Watchlist ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS watchlist (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  added_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, auction_id)
);

-- ─── Notifications ────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,               -- outbid|ending_soon|won|new_listing|bid_placed
  title      TEXT NOT NULL,
  message    TEXT NOT NULL,
  auction_id TEXT REFERENCES auctions(id) ON DELETE SET NULL,
  is_read    INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Custom Badges ────────────────────────────────────
CREATE TABLE IF NOT EXISTS custom_badges (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  icon        TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auction_badges (
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  badge_id   TEXT NOT NULL REFERENCES custom_badges(id) ON DELETE CASCADE,
  PRIMARY KEY (auction_id, badge_id)
);

-- ─── Indexes ──────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_auctions_status    ON auctions(status);
CREATE INDEX IF NOT EXISTS idx_auctions_category  ON auctions(category);
CREATE INDEX IF NOT EXISTS idx_auctions_seller    ON auctions(seller_id);
CREATE INDEX IF NOT EXISTS idx_auctions_end_time  ON auctions(end_time);
CREATE INDEX IF NOT EXISTS idx_auctions_featured  ON auctions(featured);
CREATE INDEX IF NOT EXISTS idx_bids_auction       ON bids(auction_id);
CREATE INDEX IF NOT EXISTS idx_bids_bidder        ON bids(bidder_id);
CREATE INDEX IF NOT EXISTS idx_notifs_user        ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_sessions_user      ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token     ON sessions(refresh_token);
