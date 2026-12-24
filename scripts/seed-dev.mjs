// Fills the LOCAL dev database with made-up but realistic traffic, so the dashboard can be
// designed and checked with real-looking numbers. It never touches a remote database.
//
//   npm run db:seed:local            while `npm run dev` runs
//   npm run db:seed:local -- 8896    when it runs on another port
//
// The data is random but repeatable (fixed seed).
import { readFileSync } from 'node:fs';

const SITE = 'example.com';
const DAYS = 400;
const PORT = Number(process.argv[2] ?? 5173);
const DAY_MS = 24 * 60 * 60 * 1000;

let seed = 20261220;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pick(weighted) {
  const total = weighted.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [value, weight] of weighted) {
    roll -= weight;
    if (roll <= 0) {
      return value;
    }
  }

  return weighted[weighted.length - 1][0];
}

function poisson(mean) {
  if (mean > 50) {
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * gaussian()));
  }

  const limit = Math.exp(-mean);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= random();
  } while (p > limit);

  return k - 1;
}

function gaussian() {
  return Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
}

function hex(length) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += Math.floor(random() * 16).toString(16);
  }

  return out;
}

const POSTS = [
  ['setup-macos-for-web-development', 9],
  ['sqlite-is-enough', 3],
  ['understanding-css-grid', 6],
  ['a-tiny-http-cache', 3],
  ['writing-a-lexer-in-go', 2.5],
  ['git-worktrees-for-everyone', 4],
  ['postgres-indexes-explained', 5],
  ['laravel-queues-in-production', 3.5],
  ['my-vim-config-2026', 2],
  ['how-dns-works', 4.5],
  ['astro-content-collections', 2.5],
  ['cloudflare-workers-and-d1', 3],
  ['typescript-narrowing', 2],
  ['the-case-for-boring-tech', 1.5],
  ['regex-without-fear', 2],
  ['reading-list-2026', 1],
  ['docker-compose-tips', 3],
  ['self-hosted-analytics', 1.2],
];
const OTHER_PAGES = [
  ['home', '/', 7],
  ['posts', '/posts/', 2.5],
  ['about', '/about/', 1.2],
  ['tags-go', '/tags/go/', 0.5],
];
const NEW_POST = 'self-hosted-analytics'; // published 12 days ago, rising
const FADING_POST = 'laravel-queues-in-production'; // was popular, now fading
const SPIKE_POST = 'sqlite-is-enough'; // Hacker News front page, 9 days ago

const COUNTRIES = [
  ['US', 'San Francisco', -8, 26],
  ['US', 'New York', -5, 12],
  ['ID', 'Jakarta', 7, 14],
  ['IN', 'Bengaluru', 5.5, 10],
  ['DE', 'Berlin', 1, 8],
  ['GB', 'London', 0, 7],
  ['CA', 'Toronto', -5, 4],
  ['FR', 'Paris', 1, 4],
  ['NL', 'Amsterdam', 1, 3],
  ['BR', 'São Paulo', -3, 3],
  ['JP', 'Tokyo', 9, 3],
  ['SG', 'Singapore', 8, 3],
  ['AU', 'Sydney', 11, 2],
  ['PL', 'Warsaw', 1, 2],
];

const SOURCES = [
  [{ host: 'direct', group: 'direct' }, 24],
  [{ host: 'google.com', group: 'search' }, 36],
  [{ host: 'bing.com', group: 'search' }, 4],
  [{ host: 'duckduckgo.com', group: 'search' }, 4],
  [{ host: 'kagi.com', group: 'search' }, 0.6],
  [{ host: 'x.com', group: 'social' }, 3],
  [{ host: 'linkedin.com', group: 'social' }, 2],
  [{ host: 'reddit.com', group: 'social' }, 3],
  [{ host: 'github.com', group: 'social' }, 3],
  [{ host: 'bsky.app', group: 'social' }, 1],
  [{ host: 'dev.to', group: 'social' }, 1],
  [{ host: 'stackoverflow.com', group: 'other' }, 4],
  [{ host: 'news.google.com', group: 'other' }, 1],
  [{ host: 'mail.google.com', group: 'other' }, 1],
  [{ host: 'newsletter', group: 'campaign', utm: ['newsletter', 'email', 'december'] }, 2],
];
const AI_SOURCES = [
  [{ host: 'chatgpt.com', group: 'ai' }, 3],
  [{ host: 'perplexity.ai', group: 'ai' }, 1.2],
  [{ host: 'claude.ai', group: 'ai' }, 0.8],
];

const BROWSERS = {
  desktop: [
    [['Chrome', 'Windows'], 30],
    [['Chrome', 'macOS'], 20],
    [['Safari', 'macOS'], 10],
    [['Firefox', 'Windows'], 6],
    [['Firefox', 'Linux'], 5],
    [['Edge', 'Windows'], 7],
    [['Chrome', 'Linux'], 5],
  ],
  mobile: [
    [['Safari', 'iOS'], 45],
    [['Chrome', 'Android'], 40],
    [['Samsung Internet', 'Android'], 6],
    [['Chrome', 'iOS'], 5],
  ],
  tablet: [
    [['Safari', 'iPadOS'], 70],
    [['Chrome', 'Android'], 30],
  ],
};

// Medians in seconds; mobile readers and social visitors leave sooner.
const ENGAGED_MEDIAN = { direct: 55, search: 110, social: 30, ai: 150, other: 70, campaign: 80, internal: 60 };

const LOCAL_HOUR_WEIGHTS = [
  0.4, 0.25, 0.2, 0.15, 0.15, 0.3, 0.7, 1.3, 2.1, 2.8, 3.0, 2.9,
  2.4, 2.7, 3.0, 2.9, 2.6, 2.1, 1.7, 1.6, 1.6, 1.4, 1.0, 0.7,
].map((weight, hour) => [hour, weight]);

function sqlString(value) {
  if (value === null || value === undefined) {
    return 'NULL';
  }

  if (typeof value === 'number') {
    return String(value);
  }

  return "'" + String(value).replace(/'/g, "''") + "'";
}

function timestamp(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function pageWeight(slug, daysAgo) {
  const base = POSTS.find(([name]) => name === slug);
  if (!base) {
    return 0;
  }

  if (slug === NEW_POST) {
    return daysAgo > 12 ? 0 : 6 * (1 - daysAgo / 14);
  }

  if (slug === FADING_POST) {
    return daysAgo > 30 ? 8 : 1;
  }

  return base[1];
}

function engagedMs(group, device) {
  if (random() < 0.08) {
    return null;
  }

  if (random() < 0.32) {
    return Math.round(1500 + random() * 8000);
  }

  const median = ENGAGED_MEDIAN[group] * (device === 'mobile' ? 0.45 : 1);
  const seconds = median * Math.exp(0.9 * gaussian());
  return Math.min(30 * 60 * 1000, Math.max(10000, Math.round(seconds * 1000)));
}

function scrollDepth(ms, device) {
  if (ms === null) {
    return null;
  }

  const sec = ms / 1000;
  const base = sec < 10 ? 22 : sec < 30 ? 42 : sec < 60 ? 60 : sec < 180 ? 78 : 92;
  const jitter = gaussian() * 14 + (device === 'mobile' ? -6 : 2);
  return Math.min(100, Math.max(5, Math.round(base + jitter)));
}

const now = new Date();
const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
const rows = [];
const pageTotals = new Map();

function addEvent(event) {
  rows.push(event);
  const total = pageTotals.get(event.slug) || { views: 0, likes: 0 };
  if (event.type === 'view') {
    total.views += 1;
  } else if (event.type === 'like') {
    total.likes += event.value;
  }

  pageTotals.set(event.slug, total);
}

function landingPage(daysAgo, spike) {
  if (spike) {
    return { slug: SPIKE_POST, path: `/posts/${SPIKE_POST}/` };
  }

  const options = POSTS.map(([slug]) => [{ slug, path: `/posts/${slug}/` }, pageWeight(slug, daysAgo)])
    .concat(OTHER_PAGES.map(([slug, path, weight]) => [{ slug, path }, weight]))
    .filter(([, weight]) => weight > 0);
  return pick(options);
}

function visit(day, daysAgo, spike) {
  const [country, city, offset] = pick(COUNTRIES.map((entry) => [entry, entry[3]]));
  const localHour = pick(LOCAL_HOUR_WEIGHTS);
  const utcMinutes = (localHour - offset) * 60 + Math.floor(random() * 60);
  let start = new Date(day + utcMinutes * 60 * 1000 + Math.floor(random() * 60) * 1000);
  if (start > now) {
    start = new Date(now.getTime() - Math.floor(random() * 30 * 60 * 1000));
  }

  const device = pick([['desktop', 58], ['mobile', 37], ['tablet', 5]]);
  const [browser, os] = pick(BROWSERS[device]);
  const aiWeight = daysAgo < 120 ? 1 + (120 - daysAgo) / 40 : 0.3;
  const source = spike
    ? pick([[{ host: 'news.ycombinator.com', group: 'social' }, 85], [SOURCES[0][0], 10], [{ host: 'lobste.rs', group: 'social' }, 5]])
    : pick(SOURCES.concat(AI_SOURCES.map(([entry, weight]) => [entry, weight * aiWeight])));
  const legacy = daysAgo > 300;
  const visitor = legacy ? null : hex(16);
  const pages = random() < (source.group === 'search' ? 0.66 : 0.55) ? 1 : 1 + poisson(1.1) + 1;
  let page = landingPage(daysAgo, spike);
  let at = start;

  for (let i = 0; i < pages; i++) {
    if (at > now) {
      break;
    }

    const group = i === 0 ? source.group : 'internal';
    const ms = legacy ? null : engagedMs(group, device);
    const depth = legacy ? null : scrollDepth(ms, device);
    const view = {
      type: 'view',
      slug: page.slug,
      path: page.path,
      referrer: i === 0 ? source.host : 'internal',
      source_group: group,
      country,
      city,
      browser,
      os,
      device,
      created_at: timestamp(at),
      value: 1,
      visitor_hash: visitor,
      engaged_ms: ms,
      scroll_depth: depth,
      utm: i === 0 ? source.utm : null,
    };
    addEvent(view);

    const button = legacy ? null : pick([[null, 88], ['Copy code', 7], ['Subscribe', 4], ['Send contact form', 1]]);
    for (let clicks = button ? 1 + poisson(0.3) : 0; clicks > 0; clicks--) {
      addEvent({ ...view, type: 'click', path: button, engaged_ms: null, scroll_depth: null });
    }

    if (page.slug !== 'home' && random() < (spike ? 0.012 : 0.02)) {
      addEvent({
        type: 'like',
        slug: page.slug,
        path: page.path,
        referrer: 'internal',
        source_group: 'internal',
        country,
        city,
        browser,
        os,
        device,
        created_at: timestamp(new Date(at.getTime() + 30000)),
        value: 1 + Math.floor(random() * 3),
        visitor_hash: visitor,
        engaged_ms: null,
        scroll_depth: null,
        utm: null,
      });
    }

    at = new Date(at.getTime() + (ms || 30000) + 5000);
    page = landingPage(daysAgo, false);
  }
}

for (let daysAgo = DAYS - 1; daysAgo >= 0; daysAgo--) {
  const day = today - daysAgo * DAY_MS;
  const weekday = new Date(day).getUTCDay();
  const weekFactor = weekday === 0 || weekday === 6 ? 0.68 : weekday === 2 ? 1.12 : 1;
  const growth = 0.55 + 0.45 * ((DAYS - daysAgo) / DAYS);
  const visitors = poisson(34 * weekFactor * growth);
  for (let i = 0; i < visitors; i++) {
    visit(day, daysAgo, false);
  }

  const spikeVisitors = daysAgo === 9 ? 420 : daysAgo === 8 ? 90 : daysAgo === 64 ? 60 : 0;
  for (let i = 0; i < spikeVisitors; i++) {
    visit(day, daysAgo, true);
  }
}

rows.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));

const statements = [
  readFileSync('schema.sql', 'utf8'),
  'DELETE FROM events;',
  'DELETE FROM page_stats;',
  'DELETE FROM sites;',
  'DELETE FROM notifications;',
  `INSERT INTO sites (id, name, domain) VALUES (${sqlString(SITE)}, 'Example blog', ${sqlString(SITE)});`,
  "INSERT INTO sites (id, name, domain) VALUES ('docs.example.com', 'Docs', 'docs.example.com');",
];
const columns =
  'site, type, slug, path, referrer, source_group, country, city, browser, os, device, created_at, value, visitor_hash, engaged_ms, scroll_depth, utm_source, utm_medium, utm_campaign';
for (let i = 0; i < rows.length; i += 400) {
  const values = rows.slice(i, i + 400).map((row) =>
    '(' +
    [
      SITE, row.type, row.slug, row.path, row.referrer, row.source_group, row.country, row.city, row.browser,
      row.os, row.device, row.created_at, row.value, row.visitor_hash, row.engaged_ms, row.scroll_depth,
      row.utm ? row.utm[0] : null, row.utm ? row.utm[1] : null, row.utm ? row.utm[2] : null,
    ]
      .map(sqlString)
      .join(', ') +
    ')'
  );
  statements.push(`INSERT INTO events (${columns}) VALUES\n${values.join(',\n')};`);
}

for (const [slug, total] of pageTotals) {
  statements.push(
    `INSERT INTO page_stats (site, slug, views, likes) VALUES (${sqlString(SITE)}, ${sqlString(slug)}, ${total.views}, ${total.likes});`
  );
}

// The local database explorer of `cf dev`. A deployed Worker does not have it.
const databases = `http://localhost:${PORT}/cdn-cgi/local/explorer/api/d1/database`;

async function explorer(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!body.success) {
    throw new Error(`The local database answered ${response.status}: ${JSON.stringify(body.errors)}`);
  }

  return body.result;
}

const list = await explorer(databases, { signal: AbortSignal.timeout(5000) }).catch((cause) => {
  throw new Error(`Start the app with "npm run dev" first. Nothing usable answers on port ${PORT}.`, { cause });
});
// The local ID of the binding DB of the Worker `pagepulse`: another project can run on this port.
const uuid = 'DB-pagepulse';
if (!list.some((database) => database.uuid === uuid)) {
  throw new Error(`Port ${PORT} belongs to another project. Nothing was changed.`);
}

await explorer(`${databases}/${encodeURIComponent(uuid)}/raw`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ batch: statements.map((sql) => ({ sql })) }),
});
console.log(`Loaded ${rows.length} events into the local database.`);
