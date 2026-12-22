import type { ReportWeek } from './email-dates';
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
  /** Views on the median day of the four weeks before. */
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

function topLists(pages: TopPage[], sources: TopSource[]): Section['lists'] {
  return [
    { title: 'Top pages', rows: pages.map((page) => ({ name: page.path, views: page.views })) },
    { title: 'Top sources', rows: sources },
  ].filter((list) => list.rows.length > 0);
}

function render(subject: string, sections: Section[], note: string): EmailContent {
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
        ...(section.link ? ['', section.link] : []),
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
${section.link ? `<p style="margin:14px 0 0"><a href="${escapeHtml(section.link)}" style="color:#5552a8">Open the report</a></p>` : ''}
</div>`,
  )
  .join('\n')}
<p style="color:#56627a;font-size:12px">${escapeHtml(note)}</p>
</div>
</body>
</html>`;

  // A name typed by hand could hold a line break, which a subject must not.
  return { subject: subject.replace(/[\u0000-\u001f\u007f]+/g, ' '), text, html };
}

export function weeklyEmail(week: ReportWeek, sites: SiteWeek[], dashboard?: string): EmailContent {
  const range = `${dateLabel(week.first)} – ${dateLabel(week.last)}`;
  const total = sites.reduce((sum, site) => sum + site.current.views, 0);
  const sections = sites.map(({ current, previous, ...site }) => {
    const visitorsComparable =
      current.hashed_views === current.views && previous.hashed_views === previous.views;
    return {
      title: site.name || site.domain,
      link: reportLink(dashboard, { site: site.id, period: 'custom', from: week.first, to: week.last }),
      lines:
        current.views === 0 && current.likes === 0
          ? [`No page views${previous.views > 0 ? `. The week before had ${number.format(previous.views)}` : ''}.`]
          : [
              count(current.views, 'page view') + change(current.views, previous.views),
              count(current.visitors, 'visitor') +
                (visitorsComparable ? change(current.visitors, previous.visitors) : ''),
              count(current.likes, 'like') + change(current.likes, previous.likes),
            ],
      lists: topLists(site.pages, site.sources),
    };
  });

  return render(
    `Weekly report: ${count(total, 'view')}, ${range}`,
    sections,
    `${range}, compared with the week before. Sent by Pagepulse.`,
  );
}

export function spikeEmail(spike: Spike, dashboard?: string): EmailContent {
  const usual = Number.isInteger(spike.usual) ? number.format(spike.usual) : spike.usual.toFixed(1);
  return render(
    `${spike.domain}: ${count(spike.views, 'view')} in 24 hours`,
    [
      {
        title: spike.name || spike.domain,
        link: reportLink(dashboard, { site: spike.id, period: '24h' }),
        lines: [`${count(spike.views, 'page view')} in the last 24 hours. A usual day has ${usual}.`],
        lists: topLists(spike.pages, spike.sources),
      },
    ],
    'You get at most one such email per site in 48 hours. Sent by Pagepulse.',
  );
}
