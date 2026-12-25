export interface Env {
  DB: D1Database;
  EVENT_LIMITER: RateLimit;
  LIKE_LIMITER: RateLimit;
  // Legacy routes only (/api/views, /api/likes, /api/stats) when the caller sends no site.
  DEFAULT_SITE?: string;
  // Optional: the Access application's audience (AUD) tag; when set, other Access apps are refused.
  ACCESS_AUD?: string;
  // The audience tag of the Access application for /mcp. Without it and ACCESS_AUD, the MCP server is off.
  MCP_ACCESS_AUD?: string;
  // The weekly and spike emails. Without the binding, a sender and a recipient, nothing is sent.
  EMAIL?: SendEmail;
  REPORT_EMAIL?: string;
  REPORT_FROM?: string;
  // An IANA name such as Europe/Berlin; UTC when missing.
  REPORT_TIME_ZONE?: string;
  // Where the emails link to, such as https://stats.example.com; no links when missing.
  DASHBOARD_URL?: string;
  // Optional: the bucket for the daily backup. Only `npm run deploy:backups` adds it.
  BACKUPS?: R2Bucket;
}

export interface Site {
  id: string;
  name: string;
  domain: string;
  created_at: string;
  /** 1 when the public list of popular pages is on. */
  popular: number;
  /** 1 when the public statistics page is on. */
  public_stats: number;
}

export interface SiteActivity {
  id: string;
  last_view: string | null;
  views_24h: number;
}

export type EventType = 'view' | 'like' | 'outbound' | 'click' | 'missing';
export type SourceGroup = 'direct' | 'internal' | 'search' | 'social' | 'ai' | 'campaign' | 'other';
export type DeviceType = 'desktop' | 'mobile' | 'tablet';
export type Period = '24h' | '7d' | '30d' | '90d' | '12mo' | 'all' | 'custom';

export type QualityGroup = 'channels' | 'referrers' | 'campaigns';

export interface SourceQuality {
  name: string | null;
  medium?: string | null;
  campaign?: string | null;
  detail: string | null;
  views: number;
  visitors: number;
  bounced: number;
  reading_views: number;
  completed_reads: number;
  scroll_views: number;
  avg_scroll_depth: number | null;
}

export interface BreakdownFilters {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  channel?: SourceGroup | null;
  referrer?: string | null;
  device?: string | null;
  browser?: string | null;
  os?: string | null;
  country?: string | null;
  city?: string | null;
  excludePage?: string | null;
  excludeChannel?: SourceGroup | null;
  excludeReferrer?: string | null;
  excludeDevice?: string | null;
  excludeBrowser?: string | null;
  excludeOs?: string | null;
  excludeCountry?: string | null;
  excludeCity?: string | null;
}

export interface Totals {
  visitors: number;
  views: number;
  likes: number;
  bounce_rate: number | null;
  avg_engaged_seconds: number | null;
  avg_scroll_depth: number | null;
  views_per_visitor: number | null;
  /** Page views that did not come from another page of the same site; the base for source shares. */
  external_views: number;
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

export interface TopPage {
  slug: string;
  path: string;
  views: number;
}

export interface PageBreakdown {
  slug: string;
  path: string;
  views: number;
  visitors: number;
  timed_views: number;
  avg_engaged_seconds: number | null;
  scroll_views: number;
  avg_scroll_depth: number | null;
  likes: number;
  previous_views: number;
}

export interface TopSource {
  name: string;
  channel: SourceGroup;
  views: number;
}

export interface Insight {
  kind:
    | 'peak'
    | 'new_source'
    | 'rising_page'
    | 'ai_assistants'
    | 'deep_read'
    | 'channel_shift'
    | 'fading_page'
    | 'device_gap'
    | 'channel_gap'
    | 'top_page_share'
    | 'quick_exits'
    | 'best_time'
    | 'read_to_end'
    | 'early_dropoff';
  tone: 'good' | 'bad' | 'neutral';
  // A short opener the page shows in bold; it ends with a period.
  lead: string;
  text: string;
  // A slug: the page links the note to that page's view.
  page?: string;
}

export interface BucketDetails {
  views: number;
  pages: TopPage[];
  sources: TopSource[];
}

export interface Breakdown {
  site: string;
  period: Period;
  page: string | null;
  range: { from: string; to: string };
  back: number;
  previous_range: { from: string; to: string } | null;
  generated_at: string;
  ongoing: boolean;
  tz_offset: number;
  summary: Totals & { pages: number };
  previous: Totals;
  series: {
    granularity: Granularity;
    points: (SeriesPoint & { top_source: TopSource | null; top_page: TopPage | null })[];
    previous: SeriesPoint[];
  };
  visitor_views: number;
  reader_totals: {
    reading_views: number;
    completed_reads: number;
    transitions: number;
    exits: number;
    clicks: number;
    button_clicks: number;
  };
  pages: (PageBreakdown & { reading_views: number; completed_reads: number })[];
  journeys: { path: string; next_path: string; transitions: number }[];
  exits: { path: string; exits: number; eligible_views: number }[];
  outbound: { slug: string; destination: string; clicks: number }[];
  /** Clicks on the buttons that the owner named. Visitors are counted once a day for each button. */
  buttons: { name: string; clicks: number; visitors: number }[];
  /** Visits to the site's 404 page; empty while a page or another filter is on. */
  missing: { path: string; source: string | null; hits: number }[];
  /** Null while a page or another filter is on. */
  missing_hits: number | null;
  /** Every active site in a report over all sites; null in the report of one site. */
  projects:
    | { id: string; name: string; domain: string; views: number; visitors: number; previous_views: number }[]
    | null;
  entry_pages: PageBreakdown[];
  channels: {
    channel: SourceGroup;
    views: number;
    visitors: number;
    timed_views: number;
    avg_engaged_seconds: number | null;
    previous_views: number;
  }[];
  referrers: { name: string; channel: SourceGroup; views: number; previous_views: number }[];
  hours: { day: number; hour: number; views: number }[];
  engagement: {
    bins: { label: string; min_seconds: number; max_seconds: number | null; views: number }[];
    total: number;
  };
  scroll: {
    bins: { label: string; min_depth: number; max_depth: number | null; views: number }[];
    total: number;
  };
  campaigns: { source: string | null; medium: string | null; campaign: string | null; views: number; previous_views: number }[];
  countries: { code: string; views: number }[];
  cities: { city: string; country: string; views: number }[];
  browsers: { name: string; views: number }[];
  operating_systems: { name: string; views: number }[];
  devices: { name: string; views: number; timed_views: number; avg_engaged_seconds: number | null }[];
  insights: Insight[];
}
