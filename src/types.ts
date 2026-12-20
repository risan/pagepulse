export interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
  DEFAULT_SITE?: string;
}

export type EventType = 'view' | 'like';
export type SourceGroup = 'direct' | 'internal' | 'search' | 'social' | 'ai' | 'campaign' | 'other';
export type DeviceType = 'desktop' | 'mobile' | 'tablet';

export interface IngestPayload {
  site?: string;
  slug?: string;
  path?: string;
  referrer?: string;
  count?: number; // for likes
}

export interface PageStat {
  site: string;
  slug: string;
  views: number;
  likes: number;
  updated_at: string;
}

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
