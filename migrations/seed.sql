-- ══════════════════════════════════════════════════════
--  Seed – Sample data for local development
--  Run: npm run seed:local
-- ══════════════════════════════════════════════════════

-- Admin user (password: admin123  — bcrypt hash placeholder, replace with real hash)
INSERT OR IGNORE INTO users (id, name, email, password_hash, location, is_admin)
VALUES (
  'usr_admin_001',
  'Admin',
  'admin@liquidglass.io',
  '$2a$12$PLACEHOLDER_HASH_REPLACE_ME',
  'Global',
  1
);

-- Sample seller
INSERT OR IGNORE INTO users (id, name, email, password_hash, location, rating)
VALUES (
  'usr_seller_001',
  'TechVault Pro',
  'seller@liquidglass.io',
  '$2a$12$PLACEHOLDER_HASH_REPLACE_ME',
  'San Francisco, CA',
  4.8
);

-- Sample badges
INSERT OR IGNORE INTO custom_badges (id, name, icon, description)
VALUES
  ('badge_auth', 'Authenticated', '✓', 'Verified authentic item'),
  ('badge_rare', 'Rare Find', '💎', 'Hard to find item'),
  ('badge_hot', 'Hot Item', '🔥', 'High demand');

-- Sample live auction
INSERT OR IGNORE INTO auctions (
  id, seller_id, title, description, category, condition,
  starting_bid, bid_increment, current_bid, status, featured,
  start_time, end_time, has_free_shipping, has_authenticity_guarantee
) VALUES (
  'auc_demo_001',
  'usr_seller_001',
  'Apple MacBook Pro 16" M3 Max',
  'Like-new MacBook Pro with M3 Max chip, 36GB RAM, 1TB SSD. Barely used for 3 months.',
  'electronics',
  'open_box',
  2400.00,
  50.00,
  2750.00,
  'live',
  1,
  datetime('now', '-2 hours'),
  datetime('now', '+22 hours'),
  1,
  1
);
