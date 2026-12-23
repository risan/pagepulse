# Pagepulse

Web analytics for your own websites. It runs in your Cloudflare account, uses no cookies, and fits the
free plan for most personal sites. **[See what it looks like](https://pagepulse.risanb.com)**.

- See your visitors, top pages, traffic sources, countries, and reading time in one dashboard.
- Add one script tag of about 2 KB to each site. One install serves many sites.
- Show view counts, likes, and popular posts on your pages.
- Get a weekly report by email, and a message when a site suddenly has much more traffic.

## Contents

- [What you need](#what-you-need)
- [Set it up](#set-it-up)
  1. [Get the code](#1-get-the-code)
  2. [Create the database](#2-create-the-database)
  3. [Deploy](#3-deploy)
  4. [Add your domain](#4-add-your-domain)
  5. [Protect the dashboard](#5-protect-the-dashboard)
  6. [Add your first site](#6-add-your-first-site)
  7. [Turn on emails (optional)](#7-turn-on-emails-optional)
- [If something does not work](#if-something-does-not-work)
- [Guides](#guides)
- [What it costs](#what-it-costs)
- [Privacy](#privacy)
- [Local development](#local-development)
- [License](#license)

## What you need

- A [Cloudflare account](https://dash.cloudflare.com/sign-up). The free plan is enough.
- A domain in that account. The dashboard needs an address on it, such as `stats.example.com`.
- [Node.js](https://nodejs.org) 24 and Git on your computer.

## Set it up

### 1. Get the code

```bash
git clone https://github.com/risan/pagepulse.git
cd pagepulse
npm ci
npx wrangler login
```

The last command opens your browser. Sign in there to connect your Cloudflare account.

### 2. Create the database

```bash
npx wrangler d1 create cf-analytics
```

The command prints a `database_id`. Open `wrangler.jsonc` and replace the `database_id` under
`d1_databases` with yours. If the command offers to edit the file for you, answer no.

In the same file, replace the whole `previews` block at the end with `"previews": {}`. It holds the author's
own test database.

Then create the tables:

```bash
npm run db:init:remote
```

### 3. Deploy

```bash
npm run deploy
```

Your Worker is online now. The dashboard answers "403" until you finish step 5.

### 4. Add your domain

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com), then **Workers & Pages** → `pagepulse`.
2. Open **Settings** → **Domains & Routes** → **Add** → **Custom domain**.
3. Enter an address on your domain, such as `stats.example.com`.

### 5. Protect the dashboard

Cloudflare Access is the login page of your dashboard. It is free for up to 50 people.

1. In the Cloudflare dashboard, open **Zero Trust** → **Access controls** → **Applications**.
2. Choose **Create new application** → **Self-hosted and private** → **Add public hostname**.
3. Enter the address from step 4, and `dashboard` as the path.
4. Add a policy with the action **Allow** that includes your email address. Save.

The path matters. Protect only `dashboard`, so that `/script.js` and `/api` stay open. Otherwise nothing
is counted.

Now open `https://stats.example.com/dashboard` and sign in.

**Recommended:** open the application again, copy its **Application Audience (AUD) Tag**, and store it.
The dashboard then accepts only this application:

```bash
npx wrangler secret put ACCESS_AUD
```

### 6. Add your first site

1. In your new dashboard, open **Sites** → **Add site** and enter your website's domain.
2. Copy the script tag into the `<head>` of every page of that website:

   ```html
   <script defer src="https://stats.example.com/script.js" data-site="example.com"></script>
   ```

3. Open your website, then **Stats** in the dashboard. Your visit is there.

To leave out your own visits, open your site once with `?pagepulse=ignore` at the end of the address.

### 7. Turn on emails (optional)

You get a report every Monday, and a message when a site suddenly has much more traffic.
[Follow the email steps](./docs/setup.md#emails).

## If something does not work

| What you see | What to do |
| :--- | :--- |
| The dashboard answers "403" | Access does not protect this address yet. Check the hostname and the path `dashboard` in step 5. |
| "403" after signing in | `ACCESS_AUD` holds the tag of another application. Copy it again. |
| `/script.js` asks you to sign in | Access protects the whole address. Set its path to `dashboard`. |
| No visits arrive | `data-site` must be the domain that you added under **Sites**. Subdomains are separate sites. Visits from `localhost` are not counted. |

## Guides

| Guide | What is in it |
| :--- | :--- |
| [Setup](./docs/setup.md) | Emails, automatic deploys, all settings |
| [Tracking](./docs/tracking.md) | Script options, your own visits, missing pages, campaigns, likes and view counts |
| [Dashboard](./docs/dashboard.md) | Periods, filters, search, notes, and exports |
| [Metrics and privacy](./docs/metrics.md) | How each number is counted, and what is stored |
| [HTTP API](./docs/api.md) | Every route, for your own code |
| [Upgrading](./docs/upgrading.md) | Database changes between versions |

## What it costs

Nothing, for most personal sites. Cloudflare's free plan allows
[100,000 written and 5 million read database rows a day](https://developers.cloudflare.com/d1/platform/pricing/).
That is enough for roughly 5,000 page views a day, for all your sites together. Reports and emails read many
rows, so long periods need more. [See the limits](./docs/metrics.md#limits). Above them you need the paid
Workers plan.

## Privacy

Pagepulse sets no cookies, and has no field for the IP address of a visitor. It counts visitors with a hash
that changes every day, so the hash of today does not match the hash of tomorrow. The data is in your own
Cloudflare account.
[Read what is stored](./docs/metrics.md#what-is-stored).

## Local development

```bash
npm ci
npm run db:init:local   # create the local database
npm run db:seed:local   # optional: replace all local data with made-up traffic
npm run dev             # then open http://localhost:8787/dashboard
```

You are signed in as `dev@localhost`; only local runs do this. The script does not count `localhost`, so
use the made-up traffic or [send a view yourself](./docs/api.md#when-nothing-is-counted).

Before you open a pull request:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run preview         # builds a deployment without publishing it
```

`npm run build` bundles the Vue dashboard into `dist/` and embeds it in one generated file. The Worker
serves those files only after the Access check.

The optional browser tests need Playwright, which `npm ci` does not install. With the made-up traffic
loaded, start the app in one shell, and run the tests in a second one:

```bash
npm run dev -- --local --ip 127.0.0.1 --port 8896

npm install --no-save playwright && npx playwright install chromium
npx playwright test --config scripts/playwright.config.mjs
```

## License

[MIT](./LICENSE) &copy; [Risan Bagja](https://risanb.com)
