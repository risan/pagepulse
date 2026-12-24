# Dashboard

The **Stats** page shows one site, or [all of them together](#all-projects). It opens with the last seven days. Every number is explained
in [Metrics and privacy](./metrics.md).

## Choose a period

- The tabs show the last 24 hours, 7, 30, or 90 days, 12 months, or all time. The arrows move one
  period back or forward.
- Choose the dates, or **Custom**, to open the calendar. Pick the first and the last day, then **Apply**.
  Pick the same date twice for one day. A range can have up to 366 days.
- One day shows hours. Longer periods show days. 12 months and all time show months.
- Each period is compared with the one before it. A running period is compared up to the same local time.
  All time has no comparison and no arrows.

## All projects

With two or more sites, choose **All projects** in the list of sites to see one report over all of them.

- **Projects** lists every site with its visitors, views, and change. Choose one to open its own report; the
  period and the filters stay, except filters on a page.
- Pages start with the domain of their site, such as `example.com/blog/`, so two homepages stay apart.
- Someone who visits two of your sites counts as two visitors. Pagepulse cannot recognize one person on two
  sites, by design.
- A visit from one of your sites to another counts as traffic from that website.
- Removed sites are left out.
- The report reads the rows of every site, so it needs more of your [daily limit](./metrics.md#limits).

## Filter the report

Choose a row in **Pages**, **Traffic sources**, **Top countries**, **Top cities**, **Devices**,
**Browsers**, or **Operating systems**. Filters of different lists add up, and show as chips above the report. A new choice replaces a filter that it
contradicts. Most
rows also have a button that leaves this value out.

The address of the page holds the site, period, and filters, so you can bookmark a report. **Copy report
link** copies it for others. They still need access to your dashboard.

**Saved filters** keeps named sets of filters in your browser, for each site and signed-in person. Anyone who
uses the same browser profile can see them.

## Find a page

Press `/` to search all page views ever counted. Type words in any order, or skip letters: `fix bl`
and `fxng` both find `/fixing-blurry-images/`. Use the arrow keys, then Enter. Your dates and other filters
stay, but a page that you left out before is no longer left out. The search box inside **Pages** looks only at the rows of the current list.

## Look closer

- **Chart**: choose a point to see the five top pages and sources of that hour, day, or month. With the
  keyboard, use the arrow keys and Enter.
- **Chart notes**: mark a date, such as a release. Notes stay in your browser, which must allow storage.
- **Insights**: short sentences about what changed, such as a rising page or a new source.
- **Change**: point at a value to see the counts before and now.
- **Quality** in **Traffic sources**: compare reading completion, bounce rate, and average scroll depth for each
  source.
- **Campaigns** in **Traffic sources**: views by UTM tag. **UTM filters** matches any mix of source,
  medium, and campaign.
- **Reading completion** → **Below average**: pages among the ten busiest, with at least 20 measured views,
  that people finish less often than the average of the report.
- **Button clicks**: how often visitors clicked the buttons that you [gave a name](./tracking.md#button-clicks), and
  the share of visitors who did.
- **Missing pages**: the most used links to your 404 page, by address and where people came from, if known.
  To count them, your 404 page needs [its own script tag](./tracking.md#missing-pages). Filters do not apply here, so the list is empty while one is on.
- **Visitor map**: drag to turn the globe, and use **+** and **−** to zoom. Point at a country or city in
  the lists to fly there. City positions are approximate.

## Export

Where a chart or list has **View data**, choose it to see the rows, then **Download CSV**. The file has all matching
rows in the order that you see. It holds totals only, never single visits.

Lists hold at most 50 pages, 20 websites, and 10 campaigns. A search or export of a list
covers only these.

## Good to know

- Reports are cached for one minute (24 hours, 7 days, custom) or ten minutes (the other periods).
  **Refresh** within that time can show the same numbers.
- The number of live visitors is never cached. It covers the last 5 minutes.
- Saved filters, notes, and recent pages are stored in your browser. They are not in shared links.
- Cloudflare supplies the city names. Their positions on the map come from
  [GeoNames](https://www.geonames.org/), for capitals and places with at least 15,000 people. Other cities show
  at the center of their country.
