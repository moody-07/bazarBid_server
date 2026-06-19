// ──────────────────────────────────────────────────────
//  Shared domain types (mirrors frontend types/index.ts)
// ──────────────────────────────────────────────────────

export type CategoryId =
  | 'electronics'
  | 'watches'
  | 'vehicles'
  | 'art'
  | 'collectibles'
  | 'realestate'
  | 'jewelry'
  | 'fashion';

export type Condition = 'new' | 'open_box' | 'used' | 'vintage';

export type AuctionStatus = 'upcoming' | 'live' | 'ending_soon' | 'ended';

export type NotificationType =
  | 'outbid'
  | 'ending_soon'
  | 'won'
  | 'new_listing'
  | 'outbid_win'
  | 'bid_placed';

// ─── DB row shapes ────────────────────────────────────

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  avatar_key: string | null;
  location: string;
  rating: number;
  auctions_won: number;
  total_bids: number;
  is_admin: number;
  is_banned: number;
  created_at: string;
  updated_at: string;
}

export interface AuctionRow {
  id: string;
  seller_id: string;
  title: string;
  description: string;
  category: string;
  condition: string;
  location: string;
  amazon_price: number | null;
  amazon_url: string | null;
  website_price: number | null;
  website_url: string | null;
  reserve_price: number | null;
  starting_bid: number;
  bid_increment: number;
  current_bid: number;
  bidder_count: number;
  watch_count: number;
  view_count: number;
  status: string;
  featured: number;
  has_free_shipping: number;
  has_authenticity_guarantee: number;
  has_easy_returns: number;
  condition_details: string | null;
  start_time: string;
  end_time: string;
  created_at: string;
  updated_at: string;
}

export interface BidRow {
  id: string;
  auction_id: string;
  bidder_id: string;
  amount: number;
  is_highest: number;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  auction_id: string | null;
  is_read: number;
  created_at: string;
}

export interface ImageRow {
  id: string;
  auction_id: string;
  r2_key: string;
  position: number;
  created_at: string;
}

export interface BadgeRow {
  id: string;
  name: string;
  icon: string;
  description: string;
  created_at: string;
}

// ─── API request/response shapes ─────────────────────

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface JWTPayload {
  sub: string;    // user id
  email: string;
  name: string;
  isAdmin: boolean;
  iat: number;
  exp: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ApiError {
  error: string;
  code?: string;
  details?: unknown;
}
