export interface Env {
  DB: D1Database;
  EVENT_LIMITER: RateLimit;
  LIKE_LIMITER: RateLimit;
  // Legacy routes only (/api/views, /api/likes, /api/stats) when the caller sends no site.
  DEFAULT_SITE?: string;
  // Optional: the Access application's audience (AUD) tag; when set, other Access apps are refused.
  ACCESS_AUD?: string;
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

export interface Totals {
  visitors: number;
  views: number;
  likes: number;
  bounce_rate: number | null;
  avg_engaged_seconds: number | null;
  views_per_visitor: number | null;
}

export type Granularity = 'hour' | 'day' | 'month';

export interface SeriesPoint {
  bucket: string;
  visitors: number;
  views: number;
  likes: number;
  bounce_rate: number | null;
  avg_engaged_seconds: number | null;
  views_per_visitor: number | null;
}

export interface TopSource {
  name: string;
  channel: SourceGroup;
  views: number;
}

export interface Breakdown {
  site: string;
  period: Period;
  page: string | null;
  range: { from: string; to: string };
  tz_offset: number;
  summary: Totals & { pages: number; live_visitors: number };
  previous: Totals;
  series: {
    granularity: Granularity;
    points: (SeriesPoint & { top_source: TopSource | null })[];
    previous: SeriesPoint[];
  };
  pages: {
    slug: string;
    path: string;
    views: number;
    visitors: number;
    avg_engaged_seconds: number | null;
    likes: number;
    previous_views: number;
  }[];
  channels: {
    channel: string;
    views: number;
    visitors: number;
    avg_engaged_seconds: number | null;
    previous_views: number;
  }[];
  referrers: { name: string; channel: string; views: number; previous_views: number }[];
  hours: { day: number; hour: number; views: number }[];
  engagement: {
    bins: { label: string; min_seconds: number; max_seconds: number | null; views: number }[];
    total: number;
  };
  campaigns: { source: string; medium: string | null; campaign: string | null; views: number }[];
  countries: { code: string; views: number }[];
  cities: { city: string; country: string; views: number }[];
  browsers: { name: string; views: number }[];
  operating_systems: { name: string; views: number }[];
  devices: { name: string; views: number; avg_engaged_seconds: number | null }[];
}
