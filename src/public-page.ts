import { EFFECTIVE_SOURCE_GROUP_SQL, knownReferrerLabelSql } from './db';
import { pageLink } from './email-content';
import { reportError } from './errors';
import type { Site } from './types';
import { HOUR_MS } from './report-dates';
import { CHANNEL_LABELS, escapeHtml, periodWindow, sqlDateTime } from './utils';

export const PUBLIC_PERIODS = { '7d': '7 days', '30d': '30 days', '12mo': '12 months' } as const;
export type PublicPeriod = keyof typeof PUBLIC_PERIODS;

/** An address that few people opened can be a secret, and a country with one reader can point to a person. */
const MIN_VIEWS = 5;
const MAX_ROWS = 10;

// The free plan allows 5 million rows a day, and above that nothing is counted any more. So a report of a
// busy site is made less often: about this many rows a day for each period, but at least once a day.
const DAILY_READS = 200_000;
/** Time for one request to make a report, before another one may try. */
const LEASE_MS = 60_000;

interface Row {
  name: string;
  views: number;
}

interface PublicPageRow extends Row {
  /** Missing when one ID stands for several addresses: one of them can be a secret. */
  path?: string;
}

interface Point {
  bucket: string;
  views: number;
  visitors: number;
  /** Views that have a visitor ID. Older views have none. */
  hashed_views: number;
}

interface List<T extends Row> {
  rows: T[];
  /** Views of the rows that are left out. */
  other: number;
}

export interface PublicStats {
  views: number;
  visitors: number;
  hashed_views: number;
  likes: number;
  points: Point[];
  pages: List<PublicPageRow>;
  sources: List<Row>;
  countries: List<Row>;
  devices: List<Row>;
}

interface VisitRow {
  country: string | null;
  device: string | null;
  source: string | null;
  views: number;
}

// Only names that Pagepulse knows: any other host can be private, such as a company's own wiki, or spam.
const publicSourceSql = `CASE ${EFFECTIVE_SOURCE_GROUP_SQL}
  WHEN 'internal' THEN NULL
  WHEN 'direct' THEN '${CHANNEL_LABELS.direct}'
  WHEN 'campaign' THEN '${CHANNEL_LABELS.campaign}'
  ELSE ${knownReferrerLabelSql(`'${CHANNEL_LABELS.other}'`)}
END`;

function sum(rows: { views: number }[]): number {
  return rows.reduce((total, { views }) => total + views, 0);
}

function totalsBy(rows: VisitRow[], key: 'country' | 'device' | 'source'): Row[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const name = row[key];
    if (name) {
      totals.set(name, (totals.get(name) ?? 0) + row.views);
    }
  }

  return [...totals]
    .map(([name, views]) => ({ name, views }))
    .sort((a, b) => b.views - a.views || a.name.localeCompare(b.name));
}

function publicList<T extends Row>(sorted: T[], total: number): List<T> {
  const rows = sorted.filter(({ views }) => views >= MIN_VIEWS).slice(0, MAX_ROWS);
  return { rows, other: total - sum(rows) };
}

/**
 * Whole days in UTC. The visitor hash changes at midnight UTC, so the visitors of the days add up to the
 * visitors of the period. Three passes over the events are enough for everything on the page.
 */
export async function getPublicStats(
  db: D1Database,
  site: string,
  period: PublicPeriod,
  now: Date = new Date(),
): Promise<{ stats: PublicStats; reads: number }> {
  const window = periodWindow(period, now);
  const where = 'site = ?1 AND created_at >= ?2 AND created_at < ?3';
  const args = [site, sqlDateTime(window.from), sqlDateTime(window.currentLimit)];
  const results = await db.batch([
    db
      .prepare(
        `SELECT strftime('${window.granularity === 'month' ? '%Y-%m' : '%Y-%m-%d'}', created_at) AS bucket,
          SUM(type = 'view') AS views, SUM(type = 'view' AND visitor_hash IS NOT NULL) AS hashed_views,
          COUNT(DISTINCT CASE WHEN type = 'view' THEN visitor_hash END) AS visitors,
          SUM(CASE WHEN type = 'like' THEN value ELSE 0 END) AS likes
        FROM events WHERE ${where} AND type IN ('view', 'like') GROUP BY 1`,
      )
      .bind(...args),
    db
      .prepare(
        // The first version stored addresses as they came, also with "?token=…".
        `SELECT slug, MAX(path) AS path, MIN(path) = MAX(path) AS one_path, COUNT(*) AS views FROM events
        WHERE ${where} AND type = 'view' AND path GLOB '/*' AND path NOT GLOB '*[?#]*'
        GROUP BY slug HAVING views >= ${MIN_VIEWS} ORDER BY views DESC, slug ASC LIMIT ${MAX_ROWS}`,
      )
      .bind(...args),
    db
      .prepare(
        `SELECT country, device, ${publicSourceSql} AS source, COUNT(*) AS views
        FROM events WHERE ${where} AND type = 'view' GROUP BY 1, 2, 3`,
      )
      .bind(...args),
  ]);

  const [series, pages, visits] = results;
  const found = series.results as (Point & { likes: number })[];
  const byBucket = new Map(found.map((point) => [point.bucket, point]));
  const total = sum(found);
  const visitRows = visits.results as unknown as VisitRow[];
  const sources = totalsBy(visitRows, 'source');
  const pageResults = pages.results as { slug: string; path: string; one_path: number; views: number }[];
  const pageRows = pageResults.map(({ slug, path, one_path, views }) =>
    one_path === 1 ? { name: path, path, views } : { name: slug, views },
  );

  const stats: PublicStats = {
    views: total,
    visitors: found.reduce((count, { visitors }) => count + visitors, 0),
    hashed_views: found.reduce((count, point) => count + point.hashed_views, 0),
    likes: found.reduce((count, { likes }) => count + likes, 0),
    points: window.buckets.map((bucket) => {
      const point = byBucket.get(bucket);
      return { bucket, views: point?.views ?? 0, visitors: point?.visitors ?? 0, hashed_views: point?.hashed_views ?? 0 };
    }),
    pages: publicList(pageRows, total),
    sources: publicList(sources, sum(sources)),
    countries: publicList(totalsBy(visitRows, 'country'), total),
    devices: publicList(totalsBy(visitRows, 'device'), total),
  };
  return { stats, reads: results.reduce((rows, { meta }) => rows + meta.rows_read, 0) };
}

export interface PublicReport {
  stats: PublicStats;
  made_at: string;
}

/**
 * The saved report. When it is due, one request makes a new one, and the others get the old one meanwhile.
 * Null while the first report is being made.
 */
export async function loadPublicReport(
  db: D1Database,
  site: string,
  period: PublicPeriod,
  now: Date = new Date(),
): Promise<PublicReport | null> {
  const saved = await db
    .prepare('SELECT report, refresh_at FROM public_reports WHERE site = ?1 AND period = ?2')
    .bind(site, period)
    .first<{ report: string | null; refresh_at: string }>();
  const last = saved?.report ? (JSON.parse(saved.report) as PublicReport) : null;
  if (saved && saved.refresh_at > sqlDateTime(now)) {
    return last;
  }

  const claimed = await db
    .prepare(
      `INSERT INTO public_reports (site, period, refresh_at) VALUES (?1, ?2, ?3)
      ON CONFLICT (site, period) DO UPDATE SET refresh_at = ?3 WHERE refresh_at <= ?4 RETURNING site`,
    )
    .bind(site, period, sqlDateTime(new Date(now.getTime() + LEASE_MS)), sqlDateTime(now))
    .first();
  if (!claimed) {
    return last;
  }

  try {
    const { stats, reads } = await getPublicStats(db, site, period, now);
    const hours = Math.min(24, Math.max(1, (reads / DAILY_READS) * 24));
    const report: PublicReport = { stats, made_at: now.toISOString() };
    await db
      .prepare('UPDATE public_reports SET report = ?3, refresh_at = ?4 WHERE site = ?1 AND period = ?2')
      .bind(site, period, JSON.stringify(report), sqlDateTime(new Date(now.getTime() + hours * HOUR_MS)))
      .run();
    return report;
  } catch (error) {
    if (!last) {
      throw error;
    }

    console.error(error);
    reportError(error, 'public page');
    return last;
  }
}

const number = new Intl.NumberFormat('en-US');
const regionNames = new Intl.DisplayNames('en', { type: 'region' });

function countryName(code: string): string {
  // Cloudflare reports the Tor network as T1.
  return code === 'T1' ? 'Tor network' : /^[A-Z]{2}$/.test(code) ? (regionNames.of(code) ?? code) : code;
}

function bucketName(bucket: string, long: boolean): string {
  const month = bucket.length === 7;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: long && month ? 'long' : 'short',
    ...(month ? { year: 'numeric' } : { day: 'numeric' }),
  }).format(new Date(month ? `${bucket}-01` : bucket));
}

/** The first round number at or above the highest bar, so the label of the line is easy to read. */
function chartTop(highest: number): number {
  const step = 10 ** Math.floor(Math.log10(Math.max(highest, 1)));
  return Math.max(4, [1, 2, 3, 4, 6, 8, 10].map((factor) => factor * step).find((top) => top >= highest) ?? highest);
}

/** Without a visitor ID on every view, the number of visitors is a minimum, or not known at all. */
function visitorCount({ views, visitors, hashed_views }: Point): string {
  if (views > 0 && hashed_views === 0) {
    return 'not known';
  }

  return number.format(visitors) + (hashed_views < views ? ' or more' : '');
}

function chart(points: Point[]): string {
  const top = chartTop(Math.max(...points.map(({ views }) => views)));
  const height = (value: number) => `${((value / top) * 100).toFixed(2)}%`;
  const bars = points
    .map((point) => {
      const { bucket, views, visitors } = point;
      const title = `${bucketName(bucket, true)}. Views: ${number.format(views)}. Visitors: ${visitorCount(point)}.`;
      return `<i title="${title}"><b style="height:${height(views)}"></b><b class="visitors" style="height:${height(visitors)}"></b></i>`;
    })
    .join('');
  const middle = points[Math.floor((points.length - 1) / 2)];
  const labels = [points[0], middle, points[points.length - 1]].map(({ bucket }) => `<span>${bucketName(bucket, false)}</span>`);
  const rows = points
    .map(
      (point) =>
        `<tr><th scope="row">${bucketName(point.bucket, true)}</th><td>${number.format(point.views)}</td><td>${visitorCount(point)}</td></tr>`,
    )
    .reverse()
    .join('');

  return `<section class="panel">
  <h2>${points[0].bucket.length === 7 ? 'By month' : 'By day'} <span class="legend"><i></i> Views <i class="visitors"></i> Visitors</span></h2>
  <div class="chart" aria-hidden="true">
    <div class="scale"><span>${number.format(top)}</span><span>${number.format(top / 2)}</span><span>0</span></div>
    <div class="bars">${bars}</div>
    <div class="dates">${labels.join('')}</div>
  </div>
  <details><summary>Show the numbers</summary>
    <table><thead><tr><th scope="col">${points[0].bucket.length === 7 ? 'Month' : 'Day'}</th><th scope="col">Views</th><th scope="col">Visitors</th></tr></thead><tbody>${rows}</tbody></table>
  </details>
</section>`;
}

/** Each name is safe HTML. */
function list(title: string, rows: Row[], other: { name: string; views: number }, columns = 1): string {
  const total = sum(rows) + other.views;
  const all = other.views > 0 ? [...rows, other] : rows;
  if (all.length === 0) {
    return '';
  }

  const items = all.map(({ name, views }, index) => {
    const share = Math.round((views / total) * 100);
    return `<li${index === rows.length ? ' class="other"' : ''} style="--share:${share}%"><span class="name">${name}</span><span class="count">${number.format(views)}</span><span class="share">${share < 1 ? '&lt;1' : share}%</span></li>`;
  });
  return `<section class="panel columns-${columns}"><h2>${title} <span>Views</span></h2><ol>${items.join('')}</ol></section>`;
}

function visitorStat({ views, visitors, hashed_views }: PublicStats): string {
  if (views > 0 && hashed_views === 0) {
    return '<dd>–</dd><dd class="note">not known</dd>';
  }

  return `<dd>${number.format(visitors)}</dd>${hashed_views < views ? '<dd class="note">or more</dd>' : ''}`;
}

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:#f6f7f9;color:#132238;font:14px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit}
a:focus-visible,summary:focus-visible{outline:2px solid #5856aa;outline-offset:2px}
main{max-width:960px;margin:0 auto;padding:24px 16px}
header{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:12px;margin-bottom:14px}
h1{margin:0;font-size:22px;line-height:1.25;letter-spacing:-.02em;overflow-wrap:anywhere}
header p{margin:2px 0 0;color:#475569}
nav{display:flex;border:1px solid #dce2eb;border-radius:6px;background:#fff;overflow:hidden}
nav a{padding:6px 12px;white-space:nowrap;color:#475569;text-decoration:none}
nav a+a{border-left:1px solid #dce2eb}
nav a:hover{background:#f1f1fb}
nav a:focus-visible{outline-offset:-2px}
nav a[aria-current]{background:#f1f1fb;color:#444287;font-weight:600}
.panel,.totals{border:1px solid #dce2eb;border-radius:6px;background:#fff}
.totals{display:flex;margin:0 0 12px}
.totals div{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:6px;flex:1;padding:10px 14px}
.totals div+div{border-left:1px solid #dce2eb}
dt{width:100%;color:#475569;font-size:12px}
dd{margin:0;font-size:24px;line-height:1.25;font-weight:650;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
dd.note{color:#475569;font-size:12px;font-weight:400;letter-spacing:0}
.panel{min-width:0;padding:12px 14px}
h2{display:flex;justify-content:space-between;gap:12px;margin:0 0 8px;font-size:14px;line-height:1.4}
h2 span{color:#475569;font-size:12px;font-weight:400}
.legend{display:flex;align-items:center;gap:5px}
.legend i{width:10px;height:10px;border-radius:2px;background:#c4d5ec}
.legend .visitors{margin-left:8px}
.legend .visitors,.bars .visitors{background:#537fbc}
.chart{display:grid;grid-template-columns:auto 1fr;column-gap:8px;color:#475569;font-size:12px;font-variant-numeric:tabular-nums}
.scale{display:flex;flex-direction:column;justify-content:space-between;margin:-8px 0;line-height:16px;text-align:right;height:176px}
.bars{display:flex;height:160px;border-bottom:1px solid #9eacba;background:linear-gradient(#dce2eb,#dce2eb) 0 0/100% 1px no-repeat,linear-gradient(#edf0f5,#edf0f5) 0 50%/100% 1px no-repeat}
.bars i{position:relative;flex:1;min-width:0}
.bars i:hover{background:rgb(94 148 213/9%)}
.bars b{position:absolute;right:12%;bottom:0;left:12%;border-radius:2px 2px 0 0;background:#c4d5ec}
.dates{display:flex;grid-column:2;justify-content:space-between;padding-top:4px}
details{margin-top:8px;color:#475569;font-size:12px}
summary{width:max-content;cursor:pointer}
table{width:100%;margin-top:6px;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:4px 0;border-top:1px solid #edf0f5;font-weight:400;text-align:right}
th:first-child{text-align:left}
.lists{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:12px;margin-top:12px}
ol{margin:0 0 -3px;padding:0;list-style:none}
li{display:flex;gap:8px;margin-bottom:3px;break-inside:avoid;padding:4px 8px;border-radius:3px;background:linear-gradient(#e3ebf6,#e3ebf6) 0 0/var(--share) 100% no-repeat}
.columns-2,.columns-3{grid-column:1/-1}
.columns-2 ol{columns:2;column-gap:28px}
.columns-3 ol{columns:3;column-gap:28px}
.name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.name a{text-decoration:none}
.name a:hover{text-decoration:underline}
.count,.share{font-variant-numeric:tabular-nums}
.share{width:36px;color:#475569;text-align:right}
.other{color:#475569;background-image:linear-gradient(#edf0f5,#edf0f5)}
.empty{margin:0;color:#475569}
footer{margin-top:14px;color:#475569;font-size:12px}
footer p{margin:0 0 4px}
@media (max-width:640px){main{padding:16px 12px}.lists{grid-template-columns:minmax(0,1fr)}.lists ol{columns:1}nav{width:100%}nav a{flex:auto;padding:6px 8px;text-align:center}}
`;

function document(title: string, main: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${main}
</main>
</body>
</html>`;
}

const HEADERS: Record<string, string> = {
  'Content-Type': 'text/html; charset=utf-8',
  // Switching the page off works at once.
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export function publicStatsPage(
  site: Pick<Site, 'name' | 'domain'>,
  period: PublicPeriod,
  { stats, made_at }: PublicReport,
): Response {
  const updated = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23' });
  const name = escapeHtml(site.name);
  const domain = escapeHtml(site.domain);
  const tabs = Object.entries(PUBLIC_PERIODS).map(
    ([value, label]) => `<a href="?period=${value}"${value === period ? ' aria-current="page"' : ''}>${label}</a>`,
  );
  const pages = stats.pages.rows.map(({ name: page, path, views }) => {
    const link = path === undefined ? undefined : pageLink(site.domain, path);
    const text = escapeHtml(page);
    return { name: link ? `<a href="${escapeHtml(link)}" title="${text}">${text}</a>` : text, views };
  });
  const countries = stats.countries.rows.map(({ name: code, views }) => ({ name: escapeHtml(countryName(code)), views }));
  const devices = stats.devices.rows.map(({ name: device, views }) => ({
    name: escapeHtml(device.charAt(0).toUpperCase() + device.slice(1)),
    views,
  }));

  const report =
    stats.views === 0
      ? '<section class="panel"><p class="empty">No views in this period.</p></section>'
      : `${chart(stats.points)}
<div class="lists">
${list('Pages', pages, { name: 'Other pages', views: stats.pages.other })}
${list('Traffic sources', stats.sources.rows.map((row) => ({ ...row, name: escapeHtml(row.name) })), { name: 'Other sources', views: stats.sources.other })}
${list('Countries', countries, { name: 'Other countries', views: stats.countries.other }, 2)}
${list('Devices', devices, { name: 'Other devices', views: stats.devices.other }, 3)}
</div>`;

  return new Response(
    document(
      `${name} statistics`,
      `<header>
<div><h1>${name} statistics</h1><p><a href="https://${domain}">${domain}</a></p></div>
<nav aria-label="Period">${tabs.join('')}</nav>
</header>
<dl class="totals">
<div><dt>Visitors</dt>${visitorStat(stats)}</div>
<div><dt>Page views</dt><dd>${number.format(stats.views)}</dd></div>
${stats.likes > 0 ? `<div><dt>Likes</dt><dd>${number.format(stats.likes)}</dd></div>` : ''}
</dl>
${report}
<footer>
<p>A person counts as one visitor each day. Days are in UTC. Updated ${updated.format(new Date(made_at))} UTC.</p>
<p>Each list names up to ${MAX_ROWS} rows with at least ${MIN_VIEWS} views. The rest is “Other”. Counted without cookies by <a href="https://pagepulse.risanb.com">Pagepulse</a>.</p>
</footer>`,
    ),
    { headers: HEADERS },
  );
}

const MESSAGES = {
  404: ['No public statistics here', 'Check the address. The owner may have switched this page off.'],
  429: ['Too many requests', 'Wait a minute, then load the page again.'],
  503: ['The first numbers are being prepared', 'Load the page again in a few seconds.'],
};

/** The same answer for an unknown site and for one that is off, so nobody learns which sites exist. */
export function noPublicPage(status: keyof typeof MESSAGES = 404): Response {
  const [title, text] = MESSAGES[status];
  return new Response(document(title, `<h1>${title}</h1>\n<p>${text}</p>`), { status, headers: HEADERS });
}
