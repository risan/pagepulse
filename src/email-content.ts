import { CHANNEL_LABELS } from './utils';
import { localTimeLabel, type ReportWeek } from './email-dates';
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
}

interface Section {
  title: string;
  link: string | null;
  lines: string[];
  lists: { title: string; rows: { name: string; views: number }[] }[];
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

function topLists(pages: TopPage[], topSources: TopSource[]): Section['lists'] {
  // "Reddit" can be a link on Reddit and also the name of a campaign.
  const sources = topSources.map(({ name, channel, views }) => ({
    name: topSources.filter((source) => source.name === name).length > 1 ? `${name} (${CHANNEL_LABELS[channel]})` : name,
    views,
  }));
  return [
    { title: 'Top pages', rows: pages.map((page) => ({ name: page.path, views: page.views })) },
    { title: 'Top sources', rows: sources },
  ].filter((list) => list.rows.length > 0);
}

/** Visitors choose addresses and campaign names, which must not add lines to the email. */
function oneLine(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ');
}

function render(subject: string, rawSections: Section[], note: string): EmailContent {
  const sections = rawSections.map((section) => ({
    ...section,
    title: oneLine(section.title),
    lists: section.lists.map((list) => ({
      ...list,
      rows: list.rows.map((row) => ({ ...row, name: oneLine(row.name) })),
    })),
  }));
  const text = [
    ...sections.map((section) =>
      [
        section.title,
        ...section.lines,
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

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f6f9;color:#172033;font:14px/1.5 system-ui,sans-serif">
<div style="max-width:560px;margin:0 auto">
${sections
  .map(
    (section) => `<div style="margin:0 0 16px;padding:18px 20px;border:1px solid #dbe1ea;border-radius:10px;background:#fff">
<h2 style="margin:0 0 8px;font-size:16px">${escapeHtml(section.title)}</h2>
${section.lines.map((line) => `<p style="margin:0 0 4px">${escapeHtml(line)}</p>`).join('\n')}
${section.lists
  .map(
    (list) => `<h3 style="margin:14px 0 4px;color:#56627a;font-size:12px">${escapeHtml(list.title)}</h3>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:13px">
${list.rows
  .map(
    (row) =>
      `<tr><td style="padding:3px 12px 3px 0;word-break:break-word">${escapeHtml(row.name)}</td><td style="padding:3px 0;text-align:right">${number.format(row.views)}</td></tr>`,
  )
  .join('\n')}
</table>`,
  )
  .join('\n')}
${section.link ? `<p style="margin:14px 0 0"><a href="${escapeHtml(section.link)}" style="color:#5552a8">Open the dashboard</a></p>` : ''}
</div>`,
  )
  .join('\n')}
<p style="color:#56627a;font-size:12px">${escapeHtml(note)}</p>
</div>
</body>
</html>`;

  return { subject: oneLine(subject), text, html };
}

export function weeklyEmail(week: ReportWeek, sites: SiteWeek[], timeZone: string, dashboard?: string): EmailContent {
  const range = `${dateLabel(week.first)} – ${dateLabel(week.last)}`;
  const total = sites.reduce((sum, site) => sum + site.current.views, 0);
  const sections = sites.map(({ current, previous, ...site }) => ({
    title: sites.some(({ id, name }) => id !== site.id && name === site.name) ? `${site.name} (${site.domain})` : site.name || site.domain,
    link: reportLink(dashboard, { site: site.id, period: 'custom', from: week.first, to: week.last }),
    lines: [current, previous].every(({ views, likes }) => views === 0 && likes === 0)
      ? ['No page views or likes, as in the week before.']
      : [
          count(current.views, 'page view') + change(current.views, previous.views),
          visitorLine(current, previous),
          count(current.likes, 'like') + change(current.likes, previous.likes),
        ],
    lists: topLists(site.pages, site.sources),
  }));

  return render(
    `Weekly report: ${count(total, 'view')}, ${range}`,
    sections,
    `${range} (${timeZone} time), compared with the week before. Sent by Pagepulse.`,
  );
}

export function spikeEmail(spike: Spike, end: Date, timeZone: string, dashboard?: string): EmailContent {
  const usual = Number.isInteger(spike.usual) ? number.format(spike.usual) : spike.usual.toFixed(1);
  return render(
    `${spike.domain}: ${count(spike.views, 'view')} in 24 hours`,
    [
      {
        title: spike.name || spike.domain,
        link: reportLink(dashboard, { site: spike.id, period: '24h' }),
        lines: [`${count(spike.views, 'page view')} in 24 hours. A usual day has ${usual}.`],
        lists: topLists(spike.pages, spike.sources),
      },
    ],
    `Counted until ${localTimeLabel(end, timeZone)} (${timeZone} time). You get at most one such email per site in 48 hours. Sent by Pagepulse.`,
  );
}
