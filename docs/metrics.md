# Metrics and privacy

What each number means, how it is counted, and what is stored.

## What is stored

For each page view, Pagepulse stores:

- the page, the website or campaign that the visitor came from, and the time;
- the country and city, the browser, the operating system, and the device type;
- the time on the page and how far the visitor scrolled;
- a visitor hash that changes every day.

For a click on a button that you gave a name, it stores the name with the same details of the view.

It has no field for the IP address or the full browser name (user agent), and it sets no cookies. The data is
in your own database, for as long as you want. Some of it is also used in other places: reports are cached at Cloudflare for up
to 10 minutes, the optional emails hold the top pages and sources, the optional
[backups](./setup.md#backups) hold copies of the last 3 months, and the dashboard keeps your notes, saved
filters, and recently opened pages in your browser. Anyone can ask for the views and likes of a page ID that they know.

**Keep personal data out of your addresses.** Pagepulse removes the part after `?`, but stores the path, the
campaign tags, and the website that a visitor came from. A page such as `/invite/jane@example.com` would be in your reports, and in the
public list of popular pages if you switch it on. The public statistics page can show it too, after 5 views.

**The visitor hash** is made from a random daily value, the site, the IP address, and the user agent. The
random value changes every day at midnight UTC. The old one is deleted when the first visit of the new day
arrives. No backup holds these values. From then on, hashes cannot be calculated again, and the same person has a different hash each day.

This page explains the technology. Whether you need consent or a privacy notice depends on your country,
so check your own rules.

## Main numbers

| Number | Meaning |
| :--- | :--- |
| **Visitors** | Different people per day. Someone who visits on 3 days of a week counts as 3 visitors. In **All projects**, someone who visits 2 sites counts as 2. |
| **Page views** | Pages opened, also inside single-page apps. Prefetched links and bots that say who they are do not count. A bot that uses the name of a normal browser still counts. |
| **Views per visitor** | Page views divided by visitors. Only views with a visitor hash. |
| **Bounce rate** | The share of visitors with exactly one page view on the whole site, within the period. |
| **Time on page** | How long the page was open and visible, on average. At most 30 minutes per view. |
| **Likes** | All likes given. One visitor can add up to 10 likes per page and day. |
| **Live** | Visitors with a page view in the last 5 minutes. |

Days and hours use the time zone of your browser. The visitor hash changes at midnight UTC, so one person can
count twice on one of your days.

## Reading

- **Scroll depth**: the farthest point that the reader reached, from 0 to 100%.
- **Reading completion**: the share of views that reached at least 90% of the page and lasted at least 10
  seconds. It uses only views that report a time above zero and a depth. A short page can fit on one screen, so this is
  an estimate.
- **Coverage**: not every view reports time and depth. Each report says how many did, and counts only
  those.

## Ways through the site

- **Page transitions**: two different pages opened one after the other by the same visitor, within 30 minutes
  and on the same UTC day. Filters choose the first page.
- **Entry pages**: views that came directly or from another website.
- **Exit pages**: the last page of a visit, after 30 minutes without another view. Views from the last 30
  minutes of the report, or of a UTC day, are left out, because the visit may still go on. The exit rate divides
  exits by the other views of the page.
- **Outbound links**: clicks on links to other websites, by website and page. For GitHub links, also the
  project.
- **Button clicks**: clicks on the buttons that you [gave a name](./tracking.md#button-clicks). **Visitors** counts
  each person once a day for each button. **Share** divides them by all visitors in the report, also those who never
  saw the button. Filter by a page to compare only with the visitors of that page. The source is the one of the
  page with the button: after a move inside your site, it is an internal link.

Several open tabs or a shared network can mix up these estimates.

## Public counters

`cfAnalytics.stats()` and `/api/v1/stats` return permanent totals:

- **Views** count each visitor once per page and UTC day, so reloading a page does not raise them.
- **Likes** count every like, up to 10 per visitor, page, and UTC day.

## The public statistics page

You can [switch on a page](./setup.md#manage-sites) that anyone can read. It holds totals only, and leaves out more
than your dashboard does:

- Each list names up to 10 rows, and only rows with at least 5 views. The rest is one row, "Other".
- Traffic sources have a name only if Pagepulse knows the website, such as Google or GitHub. Every other
  website counts as "Other websites", so a private address never shows. Visits that count in the
  [Campaigns channel](./tracking.md#campaigns) show as "Campaigns", without their tags.
- A page shows its address. If one page ID stands for several addresses, it shows only the ID. Views from the first
  version of Pagepulse with a `?` in the address count as "Other pages".
- Cities, campaign names, button clicks, outbound links, missing pages, reading time, and live visitors are
  never on it.

Days are in UTC there, so its numbers can differ a little from your dashboard. They are made again after one
hour or more, and at least once a day while people open the page. The page shows the time. Switching it off works at
once. The page asks search engines not to list it.

## Limits

- Time on page is lost when a visit goes past midnight UTC, or when the visitor's IP address changes, for
  example from Wi-Fi to mobile data. The visitor hash changes in both cases.
- The dashboard uses one time-zone offset for a whole period. Where clocks change for summer time, older
  events can be one hour off.
- **Writes**: one page view writes about 7 database rows. The free plan allows 100,000 a day, so roughly
  14,000 page views. Likes, link clicks, and missing pages write rows too.
- **Reads**: the free plan allows 5 million rows a day. A report reads the rows of its period and of the
  period before, several times. All time reads every event of the site, so it needs the most.
  A public statistics page reads the rows of its period three times, whoever opens it and however often. A busy site
  gets new numbers less often, so each period reads about 200,000 rows a day, or its rows three times once a day.
  With emails on, a check every hour reads the 28 days before, for each site that had at least 50 views in the
  last 24 hours, had its first view at least 14 days ago, and got no traffic email in the last 48 hours. With
  steady traffic, this alone reaches the limit at roughly 7,000 page views a day.

- **Data from version 1** has no visitor hash, reading time, or campaigns, and counts one like per request. The
  public counters kept their old totals.

## Why a D1 database?

Cloudflare also has Workers Analytics Engine, which deletes data after 90 days and can sample it. Pagepulse
uses D1, because view counts and likes must be permanent and not sampled.
