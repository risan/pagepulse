export interface Env {
  DB: D1Database;
  EVENT_LIMITER: RateLimit;
  LIKE_LIMITER: RateLimit;
  // Legacy routes only (/api/views, /api/likes, /api/stats) when the caller sends no site.
  DEFAULT_SITE?: string;
}

export interface Site {
  id: string;
  name: string;
  domain: string;
  created_at: string;
}

export type EventType = 'view' | 'like';
export type SourceGroup = 'direct' | 'internal' | 'search' | 'social' | 'ai' | 'campaign' | 'other';
export type DeviceType = 'desktop' | 'mobile' | 'tablet';
export type Period = '24h' | '7d' | '30d' | '90d' | '12mo';

export interface AnalyticsBreakdown {
  site: string;
  period: string;
  total_views: number;
  total_likes: number;
  unique_pages: number;
  top_pages: { path: string; slug: string; views: number; likes: number }[];
  top_referrers: { referrer: string; source_group: string; count: number }[];
  top_countries: { country: string; count: number }[];
  top_cities: { city: string; country: string; count: number }[];
  browsers: { browser: string; count: number }[];
  operating_systems: { os: string; count: number }[];
  devices: { device: string; count: number }[];
  time_series: { bucket: string; views: number; likes: number }[];
}
