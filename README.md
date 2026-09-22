# cf-analytics

> Self-hostable, privacy-friendly web analytics and reaction engine built on Cloudflare Workers and Cloudflare D1.

`cf-analytics` provides lightweight, multi-tenant analytics and love/like reactions for personal websites, blogs, and side-projects with zero third-party scripts, zero tracking cookies, and no client-side fingerprinting.

![Analytics Dashboard](https://raw.githubusercontent.com/risan/cf-analytics/main/preview.png)

---

## Features

- **Privacy-First**: No cookies, no local storage tracking of visitor identities, fully GDPR/ePrivacy compliant.
- **Edge Metadata**: Tracks country, city, region, timezone, and Cloudflare data center (`colo`) automatically via `request.cf`.
- **Acquisition Referrer Classification**: Detects and groups incoming traffic (Search engines: Google, DuckDuckGo, Bing, Ecosia; Social: GitHub, X/Twitter, Reddit, Hacker News; Direct; Internal).
- **Interactive Love/Like Reactions**: Atomic upvoting/heart counter with client burst animations and optimistic updates.
- **Sub-millisecond Badge Counters**: Instant reads for article headers (`1,420 views`) without slow table scans.
- **Time-Series Breakdowns**: Analyze traffic across 24h, 7d, 30d, and 90d periods:
  - Top Pages / Routes
  - Top Referrers & Channels
  - Countries & Cities
  - Browsers, Operating Systems, & Devices (Desktop / Mobile / Tablet)
- **Built-in Monograph Dashboard**: Beautiful, responsive dashboard built with a warm paper palette and zero client dependencies.
- **Multi-Site from Day 1**: Track multiple domains (`risanb.com`, `blog.risanb.com`, etc.) on a single worker and database.

---

## Why D1 over Workers Analytics Engine (WAE)?

| Feature | Cloudflare D1 | Workers Analytics Engine (WAE) |
| :--- | :--- | :--- |
| **Data Retention** | **Permanent (Infinite)** | **90 Days (auto-purged)** |
| **Atomic Updates / Upserts** | **Yes** (`INSERT ... ON CONFLICT`) | No (append-only) |
| **Counters (Likes & Views)** | **Deterministic & Exact** | Statistical / Sampled |
| **Worker Queries** | **Native in-worker binding (`env.DB`)** | Requires external REST API + API Token |
| **Cost** | 5M reads / 100k writes per day (Free) | 100k writes / 10k reads per day (Free) |

D1 was chosen because blog view counts and love reactions must be permanent and exact, without decaying after 3 months.

---

## 3-Minute Cloudflare Dashboard Setup

You can set up `cf-analytics` entirely through the Cloudflare Dashboard UI without touching the CLI or using local tokens:

### 1. Create the D1 Database
1. In **Cloudflare Dashboard** &rarr; **Storage & Databases** &rarr; **D1 SQL Database**.
2. Click **Create database**.
3. Name: `cf-analytics`.
4. Location hint: **North America (`wnam`)** (recommended for lowest write latency for global/US traffic).
5. Click **Create**.
6. Open the **Console** tab of your new database, paste the contents of [`schema.sql`](./schema.sql), and click **Execute**.

### 2. Connect Repo to Cloudflare Workers
1. In **Cloudflare Dashboard** &rarr; **Workers & Pages** &rarr; **Create application** &rarr; **Pages** or **Workers**.
2. Connect your GitHub repository `risan/cf-analytics` via Git integration.
3. Every push to `main` will build and deploy automatically.

### 3. Bind D1 Database
1. Go to your Worker's **Settings** &rarr; **Bindings** &rarr; **Add binding**:
   - **Type**: `D1 Database`
   - **Variable name**: `DB`
   - **D1 Database**: Select `cf-analytics`
2. (Optional) Under **Variables and Secrets**, add:
   - `ADMIN_TOKEN`: A secret key to protect the dashboard and breakdown queries.
   - `DEFAULT_SITE`: `risanb.com`
3. Click **Save and Deploy**.

### 4. Custom Domain
1. In your Worker's **Settings** &rarr; **Domains & Routes** &rarr; **Add** &rarr; **Custom Domain**.
2. Enter: `stats.risanb.com` (or your preferred subdomain).

---

## Client Integration

### 1. Track Page View
```ts
fetch('https://stats.risanb.com/api/v1/event', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    site: 'risanb.com',
    slug: 'my-first-post',
    path: window.location.pathname,
    referrer: document.referrer, // capture search engines & social referrers
  }),
});
```

### 2. Love / Reaction Counter
```ts
// Increment likes:
fetch('https://stats.risanb.com/api/v1/likes', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    site: 'risanb.com',
    slug: 'my-first-post',
    count: 1,
  }),
});
```

### 3. Fetch Instant Badge Counts
```ts
// Single post:
const res = await fetch('https://stats.risanb.com/api/v1/stats?site=risanb.com&slug=my-first-post');
const { views, likes } = await res.json();

// Batch for index / archive pages:
const res = await fetch('https://stats.risanb.com/api/v1/stats/batch?site=risanb.com&slugs=post-1,post-2,post-3');
const { stats } = await res.json();
```

---

## API Reference

### Public Ingest & Fast Lookups
- `POST /api/v1/event`: Records page view with geo, city, browser, and referrer normalization.
- `POST /api/v1/likes`: Increments like reactions (clamped 1&ndash;10 per request).
- `GET /api/v1/stats?site=<site>&slug=<slug>`: Fast single-slug stats lookup.
- `GET /api/v1/stats/batch?site=<site>&slugs=<slug1>,<slug2>`: Batch stats lookup for listings.
- `GET /api/v1/health`: Worker uptime and health status.

### Admin & Reporting
- `GET /`: Interactive web dashboard.
- `GET /api/v1/analytics/breakdown?site=<site>&period=1d|7d|30d|90d`: Structured JSON breakdown by pages, referrers, countries, cities, and devices. *(Protected by `Authorization: Bearer <ADMIN_TOKEN>` when set)*.

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Initialize local SQLite D1 database
npm run db:init:local

# 3. Start local worker dev server
npm run dev

# 4. Run type checks
npm run typecheck
```

---

## License

[MIT](./LICENSE) &copy; [Risan Bagja](https://risanb.com)
