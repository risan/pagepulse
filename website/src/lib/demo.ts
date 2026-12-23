/**
 * The made-up blog in the demo, from November 24 to December 23. One of its posts reached Hacker News on December 14.
 * The totals, changes and emails are calculated from these days, so that they agree.
 */
export const days = [
  32, 29, 21, 30, 21, 33, 30, 38, 43, 36, 37, 33, 23, 24, 25, 40, 31, 27, 28, 28, 299, 252, 62, 28, 31, 30, 17, 27, 39,
  46,
];
export const before = [
  17, 34, 38, 39, 39, 26, 28, 33, 29, 36, 36, 38, 33, 25, 24, 36, 35, 37, 32, 28, 25, 25, 29, 31, 29, 45, 36, 27, 24,
  12,
];

const views = [
  52, 49, 38, 55, 34, 58, 50, 66, 72, 60, 64, 58, 41, 47, 50, 74, 61, 56, 56, 58, 587, 471, 118, 62, 71, 66, 34, 48, 60,
  66,
];
const likes = [1, 0, 2, 1, 1, 2, 0, 1, 1, 3, 1, 2, 1, 2, 1, 3, 2, 1, 2, 1, 14, 9, 3, 1, 2, 1, 1, 1, 1, 1];
/** Visitors with only one page view. */
const bounced = [
  19, 18, 12, 17, 13, 18, 18, 21, 25, 21, 20, 19, 14, 13, 13, 22, 18, 16, 16, 17, 182, 151, 35, 15, 17, 18, 11, 16, 23,
  26,
];
const seconds = [
  58, 55, 61, 64, 52, 66, 57, 60, 63, 54, 68, 59, 51, 57, 62, 66, 58, 55, 60, 61, 42, 50, 57, 63, 59, 61, 54, 60, 64,
  58,
];

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const average = (values: number[], weights: number[]) =>
  sum(values.map((value, day) => value * weights[day])) / sum(weights);
const percent = (now: number, then: number) => Math.round((now / then - 1) * 100);
const arrow = (change: number, unit: string) => `${change < 0 ? '↘' : '↗'} ${Math.abs(change)}${unit}`;
const number = (value: number) => value.toLocaleString('en-US');

/** A series as an SVG line, with `low` at the bottom and `top` at the top. */
export function line(
  values: number[],
  width: number,
  height: number,
  low = Math.min(...values),
  top = Math.max(...values),
) {
  return `M${values.map((value, at) => `${((at / (values.length - 1)) * width).toFixed(1)} ${(height - ((value - low) / (top - low)) * height).toFixed(1)}`).join('L')}`;
}

const now = {
  visitors: sum(days),
  views: sum(views),
  likes: sum(likes),
  bounce: (sum(bounced) / sum(days)) * 100,
  seconds: average(seconds, views),
};
const then = { visitors: sum(before), views: 1702, likes: 49, bounce: 61, seconds: 62 };

export const metrics = [
  {
    name: 'Visitors',
    value: number(now.visitors),
    change: arrow(percent(now.visitors, then.visitors), '%'),
    good: true,
    trend: days,
  },
  {
    name: 'Page views',
    value: number(now.views),
    change: arrow(percent(now.views, then.views), '%'),
    good: true,
    trend: views,
  },
  {
    name: 'Views per visitor',
    value: (now.views / now.visitors).toFixed(1),
    change: arrow(percent(now.views / now.visitors, then.views / then.visitors), '%'),
    good: true,
    trend: views.map((value, day) => value / days[day]),
  },
  {
    name: 'Bounce rate',
    value: `${Math.round(now.bounce)}%`,
    change: arrow(Math.round(now.bounce) - then.bounce, ' pts'),
    good: true,
    trend: bounced.map((value, day) => value / days[day]),
  },
  {
    name: 'Time on page',
    value: `${Math.round(now.seconds)}s`,
    change: arrow(percent(Math.round(now.seconds), then.seconds), '%'),
    good: false,
    trend: seconds,
  },
  {
    name: 'Likes',
    value: String(now.likes),
    change: arrow(percent(now.likes, then.likes), '%'),
    good: true,
    trend: likes,
  },
];

export const pages = [
  { path: '/posts/sqlite-is-enough/', views: 614, visitors: 598, time: '48s', scroll: 62 },
  { path: '/', views: 402, visitors: 371, time: '21s', scroll: 71 },
  { path: '/posts/setup-macos-for-web-development/', views: 388, visitors: 352, time: '1m 12s', scroll: 58 },
  { path: '/posts/how-dns-works/', views: 241, visitors: 226, time: '1m 31s', scroll: 74 },
  { path: '/posts/a-tiny-http-cache/', views: 176, visitors: 168, time: '1m 05s', scroll: 66 },
  { path: '/posts/css-grid-by-example/', views: 143, visitors: 131, time: '57s', scroll: 53 },
  { path: '/about/', views: 97, visitors: 94, time: '22s', scroll: 90 },
];

/** The busiest pages, as in the dashboard. */
export const finished = [
  { path: '/posts/sqlite-is-enough/', rate: 29 },
  { path: '/', rate: 34 },
  { path: '/posts/setup-macos-for-web-development/', rate: 37 },
  { path: '/posts/how-dns-works/', rate: 51 },
  { path: '/posts/a-tiny-http-cache/', rate: 44 },
];

export const channels = [
  { name: 'Social', views: 580, change: '+404%', share: '41%', time: '25s' },
  { name: 'Search', views: 370, change: '+2%', share: '26%', time: '1m 33s' },
  { name: 'Direct', views: 270, change: '+22%', share: '19%', time: '43s' },
  { name: 'AI assistants', views: 155, change: '+8%', share: '11%', time: '2m 18s' },
  { name: 'Other', views: 53, change: '-16%', share: '4%', time: '45s' },
];

export const websites = [
  { name: 'Hacker News', views: 437 },
  { name: 'Google', views: 301 },
  { name: 'ChatGPT', views: 118 },
  { name: 'Reddit', views: 88 },
  { name: 'DuckDuckGo', views: 69 },
  { name: 'Mastodon', views: 55 },
  { name: 'Claude', views: 37 },
];

/** `id` is the number of the country in the map, and `at` is the point that the globe turns to. */
export const countries = [
  { name: 'United States', flag: 'US', id: '840', at: [-98, 39], views: 984, share: '37%' },
  { name: 'Indonesia', flag: 'ID', id: '360', at: [114, -2], views: 415, share: '15%' },
  { name: 'India', flag: 'IN', id: '356', at: [79, 22], views: 275, share: '10%' },
  { name: 'Germany', flag: 'DE', id: '276', at: [10, 51], views: 218, share: '8%' },
  { name: 'United Kingdom', flag: 'GB', id: '826', at: [-2, 54], views: 153, share: '6%' },
  { name: 'Brazil', flag: 'BR', id: '076', at: [-52, -11], views: 97, share: '4%' },
  { name: 'France', flag: 'FR', id: '250', at: [2, 46], views: 96, share: '4%' },
  { name: 'Japan', flag: 'JP', id: '392', at: [138, 37], views: 94, share: '4%' },
];

/** Monday, December 14 to Sunday, December 20, compared with the week before. */
const compare = (values: number[]) => {
  const total = sum(values.slice(20, 27));
  return { total: number(total), change: `+${percent(total, sum(values.slice(13, 20)))}%` };
};
export const weekly = [
  { name: 'Page views', ...compare(views) },
  { name: 'Visitors', ...compare(days) },
  { name: 'Likes', ...compare(likes) },
];
export const week = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, at) => ({
  day,
  views: views[20 + at],
}));

/** From Sunday 14:00 to Monday 14:00: the first check that finds three times a usual day. */
export const hours = [4, 4, 3, 4, 5, 4, 4, 3, 2, 2, 3, 2, 4, 3, 2, 5, 4, 6, 5, 9, 14, 22, 31, 38];
export const alert = { total: sum(hours), usual: 56, most: Math.max(...hours) };
