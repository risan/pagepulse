/** The made-up blog in the demo. One of its posts reached Hacker News on December 14. */
export const days = [
  32, 29, 21, 30, 21, 33, 30, 38, 43, 36, 37, 33, 23, 24, 25, 40, 31, 27, 28, 28, 299, 252, 62, 28, 31, 30, 17, 27, 39,
  46,
];
export const before = [
  17, 34, 38, 39, 39, 26, 28, 33, 29, 36, 36, 38, 33, 25, 24, 36, 35, 37, 32, 28, 25, 25, 29, 31, 29, 45, 36, 27, 24,
  12,
];

/** The height of a value as an SVG line, from 0 at the bottom to `top` at the top. */
export function line(values: number[], width: number, height: number, top = Math.max(...values)): string {
  return `M${values.map((value, at) => `${((at / (values.length - 1)) * width).toFixed(1)} ${(height - (value / top) * height).toFixed(1)}`).join('L')}`;
}

export const metrics = [
  { name: 'Visitors', value: '1,440', change: '↗ 56%', good: true, trend: days },
  {
    name: 'Page views',
    value: '2,682',
    change: '↗ 58%',
    good: true,
    trend: days.map((value, at) => value * 1.9 + (at % 3) * 6),
  },
  {
    name: 'Views per visitor',
    value: '1.9',
    change: '↗ 1%',
    good: true,
    trend: [2, 5, 9, 3, 4, 6, 4, 3, 5, 5, 3, 7, 5, 7, 5, 6, 3, 2, 5, 4, 6, 2, 3, 2, 5, 3, 4, 4, 5, 5],
  },
  {
    name: 'Bounce rate',
    value: '59%',
    change: '↘ 2 pts',
    good: true,
    trend: [9, 6, 2, 1, 8, 5, 3, 6, 7, 4, 7, 6, 5, 4, 5, 5, 6, 7, 8, 8, 5, 6, 6, 8, 9, 7, 7, 8, 7, 5],
  },
  {
    name: 'Time on page',
    value: '54s',
    change: '↘ 13%',
    good: false,
    trend: [5, 4, 3, 5, 5, 6, 7, 5, 5, 3, 6, 5, 4, 3, 4, 3, 5, 4, 5, 6, 3, 4, 4, 5, 5, 6, 1, 4, 8, 6],
  },
  {
    name: 'Likes',
    value: '62',
    change: '↗ 27%',
    good: true,
    trend: [1, 0, 3, 2, 1, 2, 0, 1, 1, 3, 1, 2, 2, 5, 1, 2, 0, 0, 0, 1, 8, 5, 2, 0, 1, 0, 2, 0, 1, 1],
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

export const finished = [
  { path: '/posts/laravel-queues-in-production/', rate: 58 },
  { path: '/posts/how-dns-works/', rate: 51 },
  { path: '/posts/a-tiny-http-cache/', rate: 44 },
  { path: '/posts/setup-macos-for-web-development/', rate: 37 },
  { path: '/posts/sqlite-is-enough/', rate: 29 },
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

export const week = [
  ['Mon', 587],
  ['Tue', 471],
  ['Wed', 118],
  ['Thu', 62],
  ['Fri', 71],
  ['Sat', 66],
  ['Sun', 34],
] as const;

/** From Sunday 14:00 to Monday 14:00: the first check that finds three times a usual day. */
export const hours = [4, 4, 3, 4, 5, 4, 4, 3, 2, 2, 3, 2, 4, 3, 2, 5, 4, 6, 5, 9, 14, 22, 31, 38];
