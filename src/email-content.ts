import { CHANNEL_LABELS } from './utils';
import { localClock, localTimeLabel, type ReportWeek } from './email-dates';
import { DAY_MS, HOUR_MS } from './report-dates';
import type { TopPage, TopSource } from './types';
import { escapeHtml } from './utils';

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export interface WeekTotals {
  views: number;
  visitors: number;
  likes: number;
  /** Views that carry a visitor hash. Older rows have none, so their visitors are unknown. */
  hashed_views: number;
}

export interface SiteWeek {
  id: string;
  name: string;
  domain: string;
  current: WeekTotals;
  previous: WeekTotals;
  pages: TopPage[];
  sources: TopSource[];
  /** Views on each day, Monday first. */
  days: number[];
}

export interface Spike {
  id: string;
  name: string;
  domain: string;
  views: number;
  /** Views on the median day of the 28 days before, or since the first view when that is later. */
  usual: number;
  pages: TopPage[];
  sources: TopSource[];
  /** Views in each of the 24 hours, oldest first. */
  hours: number[];
}

interface Stat {
  label: string;
  value: string;
  /** What to show next to the value, such as "+23%". */
  note?: string;
  tone?: 'up' | 'down';
}

interface Chart {
  title: string;
  bars: { name: string; views: number }[];
  /** Names under the bars. Each one covers the same number of bars. */
  axis: string[];
}

interface Section {
  title: string;
  domain: string;
  link: string | null;
  /** The numbers as sentences, for the plain-text part. */
  lines: string[];
  stats: Stat[];
  intro?: string;
  chart?: Chart;
  lists: { title: string; rows: { name: string; views: number; href?: string }[] }[];
}

const number = new Intl.NumberFormat('en-US');

function count(value: number, one: string): string {
  return `${number.format(value)} ${one}${value === 1 ? '' : 's'}`;
}

function change(current: number, previous: number): string {
  if (previous === 0) {
    return current === 0 ? '' : ' (0 the week before)';
  }

  const percent = Math.round(((current - previous) / previous) * 100);
  return ` (${percent > 0 ? '+' : ''}${percent}%)`;
}

function stat(label: string, current: number, previous: number): Stat {
  const value = number.format(current);
  if (previous === 0) {
    return { label, value, note: current === 0 ? undefined : 'was 0' };
  }

  const percent = Math.round(((current - previous) / previous) * 100);
  const tone = percent === 0 ? undefined : percent > 0 ? 'up' : 'down';
  return { label, value, note: `${percent > 0 ? '+' : ''}${percent}%`, tone };
}

function dateLabel(day: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(day));
}

function reportLink(dashboard: string | undefined, query: Record<string, string>): string | null {
  return dashboard ? `${dashboard.replace(/\/+$/, '')}/dashboard?${new URLSearchParams(query)}` : null;
}

/** One line for the visitors of a week. Older views have no visitor ID, so their visitors are unknown. */
function visitorLine(current: WeekTotals, previous: WeekTotals): string {
  if (current.views > 0 && current.hashed_views === 0) {
    return 'Visitors: not known';
  }

  if (current.hashed_views < current.views) {
    return `At least ${count(current.visitors, 'visitor')}`;
  }

  const comparable = previous.hashed_views === previous.views;
  return count(current.visitors, 'visitor') + (comparable ? change(current.visitors, previous.visitors) : '');
}

function visitorStat(current: WeekTotals, previous: WeekTotals): Stat {
  const label = 'Visitors';
  if (current.views > 0 && current.hashed_views === 0) {
    return { label, value: '–', note: 'not known' };
  }

  if (current.hashed_views < current.views) {
    return { label, value: number.format(current.visitors), note: 'or more' };
  }

  return previous.hashed_views === previous.views
    ? stat(label, current.visitors, previous.visitors)
    : { label, value: number.format(current.visitors) };
}

/** Old rows can hold any text as a path, such as "@other.example", which would change the website of the link. */
function pageLink(domain: string, path: string): string | undefined {
  return path.startsWith('/') && path.length <= 256 ? `https://${domain}${path}` : undefined;
}

function topLists(domain: string, pages: TopPage[], topSources: TopSource[]): Section['lists'] {
  // "Reddit" can be a link on Reddit and also the name of a campaign.
  const sources = topSources.map(({ name, channel, views }) => ({
    name:
      topSources.filter((source) => source.name === name).length > 1 ? `${name} (${CHANNEL_LABELS[channel]})` : name,
    views,
  }));
  return [
    {
      title: 'Top pages',
      rows: pages.map(({ path, views }) => ({
        name: path === '/' ? 'Home page' : path,
        views,
        href: pageLink(domain, path),
      })),
    },
    { title: 'Top sources', rows: sources },
  ].filter((list) => list.rows.length > 0);
}

/** Visitors choose addresses and campaign names, which must not add lines to the email. */
function oneLine(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ');
}

/** Cuts the middle, because the end often tells two long names apart. */
function shorten(value: string): string {
  const characters = [...oneLine(value.slice(0, 1000))];
  return characters.length > 100
    ? `${characters.slice(0, 50).join('')}…${characters.slice(-49).join('')}`
    : characters.join('');
}

const COLORS = {
  ink: '#132238',
  muted: '#56657a',
  line: '#dce2eb',
  accent: '#5856aa',
  bar: '#7f9fcc',
  up: '#08734d',
  down: '#b42828',
};
const CHART_HEIGHT = 44;

/** Mail programs turn names such as "news.example.com" into links. The invisible character stops that. */
function plainName(name: string): string {
  return escapeHtml(name).replace(/\./g, '&zwnj;.&zwnj;');
}

function renderStats(stats: Stat[]): string {
  const cells = stats.map(({ label, value, note, tone }) => {
    const color = tone ? COLORS[tone] : COLORS.muted;
    return `<td valign="top" style="padding:0 16px 0 0"><span style="color:${COLORS.muted};font-size:12px">${escapeHtml(label)}</span><br><b style="font-size:19px;line-height:24px;white-space:nowrap">${escapeHtml(value)}</b>${note ? ` <span style="color:${color};font-size:12px;white-space:nowrap">${escapeHtml(note)}</span>` : ''}</td>`;
  });
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${cells.join('')}</tr></table>`;
}

/** Bars made of table cells: unlike an image, they show when a mail program blocks images. */
function renderChart({ title, bars, axis }: Chart): string {
  const most = Math.max(...bars.map(({ views }) => views), 1);
  const cells = bars.map(({ name, views }) => {
    const height = views === 0 ? 1 : Math.max(2, Math.round((views / most) * CHART_HEIGHT));
    // Many narrow bars have no room for numbers.
    const label = bars.length <= 7 ? number.format(views) : '';
    const color = views === 0 ? COLORS.line : COLORS.bar;
    return `<td valign="bottom" title="${escapeHtml(name)}: ${number.format(views)}" style="width:${(100 / bars.length).toFixed(2)}%;padding:0 ${bars.length <= 7 ? 3 : 1}px;text-align:center;font-size:11px;line-height:15px">${label}<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="${height}" bgcolor="${color}" style="height:${height}px;background:${color};font-size:0;line-height:0">&nbsp;</td></tr></table></td>`;
  });
  const names = axis.map(
    (name) =>
      `<td colspan="${bars.length / axis.length}" style="padding:2px 0 0;border-top:1px solid ${COLORS.line};color:${COLORS.muted};text-align:${axis.length === bars.length ? 'center' : 'left'};font-size:11px;line-height:14px">${escapeHtml(name)}</td>`,
  );
  return `<div style="margin:10px 0 2px;color:${COLORS.muted};font-size:12px">${escapeHtml(title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>${cells.join('')}</tr><tr>${names.join('')}</tr></table>`;
}

/** Side by side when there is room, below each other on a phone. */
function renderLists(lists: Section['lists']): string {
  const blocks = lists.map(({ title, rows }, index) => {
    const lines = rows.map(({ name, views, href }) => {
      const label = href
        ? `<a href="${escapeHtml(href)}" style="color:${COLORS.accent};text-decoration:none">${escapeHtml(name)}</a>`
        : plainName(name);
      return `<tr><td style="padding:3px 8px 3px 0;border-top:1px solid ${COLORS.line};word-break:break-word">${label}</td><td valign="top" style="padding:3px 0;border-top:1px solid ${COLORS.line};text-align:right">${number.format(views)}</td></tr>`;
    });
    return `<div class="list" style="display:inline-block;width:100%;max-width:${index === 0 ? 340 : 200}px;margin:10px ${index === 0 && lists.length > 1 ? 20 : 0}px 0 0;vertical-align:top">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:18px"><tr><td style="padding:0 0 3px;font-weight:600">${escapeHtml(title)}</td><td style="padding:0 0 3px;color:${COLORS.muted};text-align:right;font-size:12px">Views</td></tr>
${lines.join('\n')}
</table></div>`;
  });
  // A space between the blocks would push the second one to the next line.
  return blocks.join('');
}

function renderButton(link: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" align="right"><tr><td bgcolor="${COLORS.accent}" style="border-radius:4px;background:${COLORS.accent}"><a href="${escapeHtml(link)}" style="display:inline-block;padding:4px 10px;color:#ffffff;font-size:12px;font-weight:600;line-height:16px;text-decoration:none;white-space:nowrap">Open dashboard</a></td></tr></table>`;
}

const PANEL = `margin:0 0 8px;padding:12px 14px;border:1px solid ${COLORS.line};border-radius:4px;background:#ffffff;word-break:break-word`;

function renderSection({ title, domain, link, stats, intro, chart, lists }: Section): string {
  return `<div style="${PANEL}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px"><tr><td style="word-break:break-word"><b style="font-size:15px">${escapeHtml(title)}</b>${title.includes(domain) ? '' : ` <span style="color:${COLORS.muted};font-size:12px">${plainName(domain)}</span>`}</td>${link ? `<td valign="top" style="padding:0 0 0 12px">${renderButton(link)}</td>` : ''}</tr></table>
${[
  intro ? `<div>${escapeHtml(intro)}</div>` : '',
  stats.length > 0 ? renderStats(stats) : '',
  chart ? renderChart(chart) : '',
  renderLists(lists),
]
  .filter(Boolean)
  .join('\n')}
</div>`;
}

/** Gmail cuts an email at about 102 KB. Sites that do not fit get one line each. */
const MAX_BYTES = 94_000;
const SUMMARY_BYTES = 600;

function siteName({ title, link }: Section): string {
  return link
    ? `<a href="${escapeHtml(link)}" style="color:${COLORS.accent};text-decoration:none">${escapeHtml(title)}</a>`
    : escapeHtml(title);
}

function renderShort(sections: Section[]): string {
  const rows = sections.map((section) => `<div>${siteName(section)}: ${escapeHtml(section.lines.join(', '))}</div>`);
  return `<div style="${PANEL};font-size:13px"><b>More sites</b>${rows.join('\n')}</div>`;
}

/** Sites without traffic need no panel each. */
function renderQuiet(sections: Section[]): string {
  return `<div style="${PANEL};font-size:13px"><b>No views or likes, as in the week before:</b> ${sections.map(siteName).join(', ')}</div>`;
}

function render(subject: string, heading: string, rawSections: Section[], note: string): EmailContent {
  const sections = rawSections.map((section) => ({
    ...section,
    title: shorten(section.title),
    lists: section.lists.map((list) => ({
      ...list,
      rows: list.rows.map((row) => ({ ...row, name: shorten(row.name) })),
    })),
  }));
  const text = [
    ...sections.map((section) =>
      [
        section.title,
        ...section.lines,
        ...(section.chart && section.chart.bars.length <= 7
          ? [
              '',
              `${section.chart.title}: ${section.chart.bars.map(({ name, views }) => `${name} ${number.format(views)}`).join(', ')}`,
            ]
          : []),
        ...section.lists.flatMap((list) => [
          '',
          `${list.title}:`,
          ...list.rows.map((row) => `- ${row.name}: ${number.format(row.views)}`),
        ]),
        ...(section.link ? ['', `Dashboard: ${section.link}`] : []),
      ].join('\n'),
    ),
    note,
  ].join('\n\n');

  const active = sections.filter(({ stats, intro }) => stats.length > 0 || intro);
  const quiet = sections.filter((section) => !active.includes(section));
  const encoder = new TextEncoder();
  const panels: string[] = [];
  let room = MAX_BYTES - sections.length * SUMMARY_BYTES;
  for (const section of active) {
    const panel = renderSection(section);
    room += SUMMARY_BYTES - encoder.encode(panel).length;
    if (room < 0) {
      break;
    }

    panels.push(panel);
  }

  const short = active.slice(panels.length);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light">
<title>${escapeHtml(oneLine(subject))}</title>
<style>@media (max-width:600px){.list{max-width:none!important;margin-right:0!important}}</style>
</head>
<body style="margin:0;padding:10px;background:#f3f5f8;color:${COLORS.ink};font:14px/20px -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:590px;margin:0 auto">
<div style="margin:0 2px 8px"><b>Pagepulse</b> <span style="color:${COLORS.muted}">${escapeHtml(heading)}</span></div>
${[...panels, short.length > 0 ? renderShort(short) : '', quiet.length > 0 ? renderQuiet(quiet) : '']
  .filter(Boolean)
  .join('\n')}
<div style="margin:0 2px;color:${COLORS.muted};font-size:12px;line-height:16px">${escapeHtml(note)}</div>
</div>
</body>
</html>`;

  return { subject: oneLine(subject), text, html };
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function weeklyEmail(week: ReportWeek, sites: SiteWeek[], timeZone: string, dashboard?: string): EmailContent {
  const range = `${dateLabel(week.first)} – ${dateLabel(week.last)}`;
  const total = sites.reduce((sum, site) => sum + site.current.views, 0);
  const sections = sites.map(({ current, previous, days, ...site }): Section => {
    const quiet = [current, previous].every(({ views, likes }) => views === 0 && likes === 0);
    return {
      title: sites.some(({ id, name }) => id !== site.id && name === site.name)
        ? `${site.name} (${site.domain})`
        : site.name || site.domain,
      domain: site.domain,
      link: reportLink(dashboard, { site: site.id, period: 'custom', from: week.first, to: week.last }),
      lines: quiet
        ? ['No page views or likes, as in the week before.']
        : [
            count(current.views, 'page view') + change(current.views, previous.views),
            visitorLine(current, previous),
            count(current.likes, 'like') + change(current.likes, previous.likes),
          ],
      stats: quiet
        ? []
        : [
            stat('Page views', current.views, previous.views),
            visitorStat(current, previous),
            stat('Likes', current.likes, previous.likes),
          ],
      chart:
        current.views > 0
          ? {
              title: 'Page views per day',
              bars: days.map((views, day) => ({ name: WEEKDAYS[day], views })),
              axis: WEEKDAYS,
            }
          : undefined,
      lists: topLists(site.domain, site.pages, site.sources),
    };
  });

  return render(
    `Weekly report: ${count(total, 'view')}, ${range}`,
    `Weekly report, ${range}`,
    sections,
    `${range} (${timeZone} time), compared with the week before. Sent by Pagepulse.`,
  );
}

export function spikeEmail(spike: Spike, end: Date, timeZone: string, dashboard?: string): EmailContent {
  const usual = Number.isInteger(spike.usual) ? number.format(spike.usual) : spike.usual.toFixed(1);
  const start = end.getTime() - DAY_MS;
  const hours = spike.hours.map((views, hour) => ({
    name: localClock(new Date(start + hour * HOUR_MS), timeZone),
    views,
  }));
  const busiest = hours.reduce((most, hour) => (hour.views > most.views ? hour : most));
  const lines = [
    `${count(spike.views, 'page view')} in 24 hours. A usual day has ${usual}.`,
    `The busiest hour started at ${busiest.name}, with ${count(busiest.views, 'page view')}.`,
  ];
  return render(
    `${spike.domain}: ${count(spike.views, 'view')} in 24 hours`,
    'Much more traffic than usual',
    [
      {
        title: spike.name || spike.domain,
        domain: spike.domain,
        link: reportLink(dashboard, { site: spike.id, period: '24h' }),
        lines,
        intro: lines.join(' '),
        stats: [],
        chart: {
          title: 'Page views per hour',
          bars: hours,
          axis: [0, 6, 12, 18].map((hour) => hours[hour].name),
        },
        lists: topLists(spike.domain, spike.pages, spike.sources),
      },
    ],
    `Counted until ${localTimeLabel(end, timeZone)} (${timeZone} time). You get at most one such email per site in 48 hours. Sent by Pagepulse.`,
  );
}

/** Unknown when the storage of the backups does not answer. */
export type LastBackup = { day: string } | 'none' | 'unknown';

function lastBackupLine(last: LastBackup): string {
  if (last === 'unknown') {
    return 'Pagepulse cannot open the storage of your backups (R2).';
  }

  return last === 'none'
    ? 'Your database has no backup yet.'
    : `The last backup of your database is from ${dateLabel(last.day)}.`;
}

export function backupEmail(last: LastBackup): EmailContent {
  const lines = [
    lastBackupLine(last),
    'Pagepulse tries again every hour.',
    'To see the reason, open your Worker in the Cloudflare dashboard, then Observability.',
  ];
  return render(
    'Your Pagepulse backups do not work',
    'Backups do not work',
    [{ title: 'Backups', domain: '', link: null, lines, intro: lines.join(' '), stats: [], lists: [] }],
    'You get at most one such email in 7 days. Sent by Pagepulse.',
  );
}
