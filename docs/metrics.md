# Metrics and privacy

What each number means, how it is counted, and what is stored.

## What is stored

For each page view, Pagepulse stores:

- the page, the website or campaign that the visitor came from, and the time;
- the country and city, the browser, the operating system, and the device type;
- the time on the page and how far the visitor scrolled;
- a visitor hash that changes every day.

It never stores the IP address or the full browser name (user agent). It sets no cookies. Everything stays in
your own database, for as long as you want.

**The visitor hash** is made from a random daily value, the site, the IP address, and the user agent. The
random value changes every day at midnight UTC, and the old one is deleted with the first request of the
new day. After that, nobody can link hashes from two days, or calculate them again.

This page explains the technology. Whether you need consent or a privacy notice depends on your country,
so check your own rules.

## Main numbers

| Number | Meaning |
| :--- | :--- |
| **Visitors** | Different people per day. Someone who visits on 3 days of a week counts as 3 visitors. |
| **Page views** | Pages opened, also inside single-page apps. Bots and prefetched links are not counted. |
| **Views per visitor** | Page views divided by visitors. |
| **Bounce rate** | The share of visitors with exactly one page view. With a page filter: the share of that page's visitors who opened no other page. |
| **Time on page** | How long the page was open and visible, on average. At most 30 minutes per view. |
| **Likes** | All likes given. One visitor can add up to 10 likes per page and day. |
| **Live** | Visitors with a page view in the last 5 minutes. |

Days and hours use the time zone of your browser. Stored times are UTC.

## Reading

- **Scroll depth**: the farthest point that the reader reached, from 0 to 100%.
- **Reading completion**: the share of views that reached at least 90% of the page and lasted at least 10
  seconds. A short page can fit on one screen, so this is an estimate.
- **Coverage**: not every view reports time and depth. Each report says how many did, and counts only
  those.

## Ways through the site

- **Page transitions**: two different pages opened within 30 minutes by the same visitor.
- **Exit pages**: the last page of a visit, after 30 minutes without another view. Views from the last 30
  minutes are left out, because the visit may still go on.
- **Outbound links**: clicks on links to other websites, by website and page. For GitHub links, also the
  project.

Several open tabs or a shared network can mix up these estimates.

## Public counters

The numbers from `cfAnalytics.stats()` and `/api/v1/stats` count each visitor once per page and day. So
reloading a page does not raise them. They are permanent and exact.

## Limits

- Time on page is lost when a visit goes past midnight UTC, or when the visitor's IP address changes, for
  example from Wi-Fi to mobile data. The visitor hash changes in both cases.
- The dashboard uses one time-zone offset for a whole period. Where clocks change for summer time, older
  events can be one hour off.
- **Writes**: one page view writes about 7 database rows. The free plan allows 100,000 a day, so about 14,000
  page views.
- **Reads**: a report reads the rows of its period and of the period before. All time reads every event of
  the site, so it needs the most.

## Why a D1 database?

Cloudflare also has Workers Analytics Engine, which deletes data after 90 days and can sample it. Pagepulse
uses D1, because view counts and likes must be exact and permanent.
