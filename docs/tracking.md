# Tracking

One script tag does the work. Everything else on this page is optional.

## The script tag

Add it to the `<head>` of every page:

```html
<script defer src="https://stats.example.com/script.js" data-site="example.com"></script>
```

It counts a page view when a page loads, and when a single-page app opens a new path with
`history.pushState` or the back button. Changes of only the query or the `#hash`, and `replaceState`, are not
counted: call `cfAnalytics.pageview()` for those. It also measures
how long the page is visible and how far people scroll, and counts clicks on links to other websites.

The script is about 2 KB (compressed). It sets no cookies, and stores nothing in a normal reader's
browser. A typical visit sends two small requests: one at the start and one at the end. It does nothing on
`localhost`, `127.0.0.1`, `[::1]`, and `*.local` addresses, and in automated browsers.

| Attribute | What it does |
| :--- | :--- |
| `data-site` | The domain that you added under **Sites**. Required. |
| `data-auto="false"` | Does not count page views by itself. Call `cfAnalytics.pageview()` in your code. |
| `data-outbound="false"` | Does not count clicks on links to other websites. |
| `data-missing` | Marks your 404 page. See [Missing pages](#missing-pages). |

For a click on a link, the script sends only the hostname of the link, plus the owner and repository for GitHub.

## Button clicks

Give a name to each button or link that matters to you. Add the attribute `data-pagepulse-click` to it:

```html
<button data-pagepulse-click="Sign up">Create your account</button>
<a href="/guide.pdf" data-pagepulse-click="Download guide">Get the guide</a>
```

The dashboard shows them under **Button clicks**: the clicks, how many visitors clicked, and their share of all
visitors. Use the same name on several pages to count them together. Names keep their capitals and have at most
64 characters. Do not put personal data in a name.

A click on a "Send" button does not tell if the form was really sent. To count something else than a click,
call this from your code:

```js
window.cfAnalytics?.click?.('Form sent');
```

A click counts only after the page view was counted, and at the time of that view. With `data-auto="false"`, call `cfAnalytics.pageview()` first.

## Ignore your own visits

Open your site once with `?pagepulse=ignore` at the end of the address:

```text
https://example.com/?pagepulse=ignore
```

This browser is no longer counted on this site: no page views, reading time, clicks, or likes. To
count it again, use `?pagepulse=count`. Both links are also in the dashboard, under **Sites** → the gear
icon.

Repeat it in each browser that you use, for `www.` if your site opens there, and after you clear the
site's data. The choice is one `localStorage` entry on your own site.

Your page still shows its view and like counts. If your code calls the HTTP API itself, check
`localStorage.getItem('pagepulse') === 'ignore'` first.

## Missing pages

Find broken links: use this tag on your 404 page, in place of the normal one:

```html
<script defer src="https://stats.example.com/script.js" data-site="example.com" data-auto="false" data-missing></script>
```

The dashboard then lists the most used broken links: the missing address, and the page or website that
people came from, if the browser tells. These visits do not count as page views.

## Campaigns

Add tags to the links that you share, for example in a newsletter:

```text
https://example.com/hello/?utm_source=newsletter&utm_medium=email&utm_campaign=december
```

The dashboard shows them under **Traffic sources** → **Campaigns**. Pagepulse reads `utm_source`,
`utm_medium`, `utm_campaign`, and `ref`.

A visit with `utm_source` or `ref` counts in the **Campaigns** channel when the browser names no page that it came
from. AI assistants such as
`chatgpt.com` tag their links themselves, and count as **AI assistants**.

## Show views and likes

`window.cfAnalytics` reads and changes the counters of a page.

```html
<p><span id="views"></span> views</p>
<button id="like">Like <span id="likes"></span></button>

<script>
  document.addEventListener('cf-analytics:pageview', (event) => {
    if (event.detail) {
      document.querySelector('#views').textContent = event.detail.views;
      document.querySelector('#likes').textContent = event.detail.likes;
    }
  });

  document.querySelector('#like').addEventListener('click', async () => {
    const result = await window.cfAnalytics?.like();
    if (result) {
      document.querySelector('#likes').textContent = result.likes;
    }
  });
</script>
```

| Call | Result |
| :--- | :--- |
| `cfAnalytics.last` | A promise with the latest page view: `{ ok, id, views, likes }` |
| `cfAnalytics.pageview()` | Counts a page view. Same result as `last` |
| `cfAnalytics.like(count, options)` | Adds 1 to 10 likes: `{ ok, views, likes }`. Options: `slug`, `keepalive` |
| `cfAnalytics.click(name)` | Counts a click with this name. Gives no result. See [Button clicks](#button-clicks) |
| `cfAnalytics.stats(slug)` | Reads the counters of this page or another one: `{ site, slug, views, likes }` |

These promises never fail. They give `null` when a request does not work, or where the script does nothing,
such as on `localhost`. When you ignore your own visits, you get the current numbers with `id: null`. One
visitor can add up to 10 likes per page and UTC day.

The event `cf-analytics:pageview` fires after each page view. Its `detail` is `{ slug, views, likes }`, or `null`.

## Page IDs

Counters belong to a page ID, also called slug. It comes from the address: `/blog/hello/` becomes
`blog/hello`, and `/` becomes `index`. To choose it yourself, for example to keep the counts after you move
a page:

```html
<meta name="cf-analytics:slug" content="hello">
```

A page ID is lowercase and at most 128 characters long. It keeps letters, digits, and
`/ _ - . ~ + @ ! $ & ' ( ) * ; =`. Commas and colons are left out, and percent-encoded characters lose
their `%`.
