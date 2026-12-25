# Pagepulse

Web analytics for your own websites. It runs in your Cloudflare account, uses no cookies, and fits the
free plan for most personal sites. **[See what it looks like](https://pagepulse.risanb.com)**.

- See your visitors, top pages, traffic sources, countries, and reading time in one dashboard.
- Add one script tag of about 2 KB to each site. One install serves many sites. Look at one
  site, or choose **All projects** to see them in one report.
- See how many visitors click your buttons, such as "Sign up".
- Show view counts, likes, and popular posts on your pages.
- Share a [public page](./docs/setup.md#manage-sites) with the main numbers of a site, if you want.
- Get a weekly report by email, and a message when a site suddenly has much more traffic.
- Ask [Claude or ChatGPT](./docs/mcp.md) about your visitors, if you want.
- Save a small copy of your data every day, if you want.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/risan/pagepulse)

## Contents

- [What you need](#what-you-need)
- [Set it up](#set-it-up)
  1. [Deploy](#1-deploy)
  2. [Add your domain](#2-add-your-domain)
  3. [Protect the dashboard](#3-protect-the-dashboard)
  4. [Add your first site](#4-add-your-first-site)
  5. [Turn on emails (optional)](#5-turn-on-emails-optional)
- [If something does not work](#if-something-does-not-work)
- [Guides](#guides)
- [What it costs](#what-it-costs)
- [Privacy](#privacy)
- [Local development](#local-development)
- [License](#license)

## What you need

- A [Cloudflare account](https://dash.cloudflare.com/sign-up). The free plan is enough.
- A domain in that account. The dashboard needs an address on it, such as `stats.example.com`.
- A GitHub or GitLab account. Or Node.js and Git, to
  [deploy from your own computer](./docs/setup.md#deploy-from-your-own-computer).

## Set it up

### 1. Deploy

1. Open **[Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/risan/pagepulse)** and sign in.
2. Connect your GitHub or GitLab account.
3. Turn off **Enable Preview builds**. Keep the other values, and deploy.

Cloudflare copies the code to your account, creates the database, and puts the Worker online.

It has no address yet. After step 2, the dashboard answers "403" until you finish step 3.

### 2. Add your domain

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com), then **Workers & Pages** → `pagepulse`.
2. Open **Settings** → **Domains & Routes** → **Add** → **Custom domain**.
3. Enter an address on your domain, such as `stats.example.com`.

### 3. Protect the dashboard

Cloudflare Access is the login page of your dashboard. It is free for up to 50 people. When you open **Zero
Trust** for the first time, choose a team name and the **Free** plan. Cloudflare asks for payment details, but
does not charge you for this plan.

1. In the Cloudflare dashboard, open **Zero Trust** → **Access controls** → **Applications**.
2. Choose **Create new application** → **Self-hosted and private** → **Add public hostname**.
3. Enter the address from step 2, and `dashboard` as the path.
4. Add a policy with the action **Allow** that includes your email address. Save.

The path matters. Protect only `dashboard`, so that `/script.js` and `/api` stay open. Otherwise nothing
is counted.

Now open `https://stats.example.com/dashboard` and sign in. The first visit creates the tables in your
database.

**Recommended:** let the dashboard accept only this application:

1. Open the application again and copy its **Application Audience (AUD) Tag**.
2. In **Workers & Pages** → `pagepulse` → **Settings** → **Variables and Secrets**, add a **Secret** with the
   name `ACCESS_AUD` and the tag as its value.

Also recommended: [fix the ID of your database](./docs/setup.md#fix-the-database-id), so that an update can never
connect another one.

### 4. Add your first site

1. In your new dashboard, open **Sites** → **Add site** and enter your website's domain.
2. Copy the script tag into the `<head>` of every page of that website:

   ```html
   <script defer src="https://stats.example.com/script.js" data-site="example.com"></script>
   ```

3. Open your website, then **Stats** in the dashboard. Your visit is there.

To leave out your own visits, open your site once with `?pagepulse=ignore` at the end of the address.

### 5. Turn on emails (optional)

You get a report every Monday, and a message when a site suddenly has much more traffic.
[Follow the email steps](./docs/setup.md#emails).

## If something does not work

| What you see | What to do |
| :--- | :--- |
| The deploy page says "Your GitHub authorization has expired" | [Deploy from your own computer](./docs/setup.md#deploy-from-your-own-computer). Or [uninstall Cloudflare's app on GitHub](https://github.com/settings/installations) and connect again. Uninstalling also stops the automatic deploys of your other Cloudflare projects |
| The deploy ends with an error about "cron triggers" | Cloudflare's free plan allows 5 timers for all your Workers together, and Pagepulse needs one, or two with [backups](./docs/setup.md#backups). Remove timers from other Workers, then deploy again. |
| The dashboard answers "403" | Access does not protect this address yet. Check the hostname and the path `dashboard` in step 3. |
| "403" after signing in | `ACCESS_AUD` holds the tag of another application. Copy it again. |
| `/script.js` asks you to sign in | Access protects the whole address. Set its path to `dashboard`. |
| No visits arrive | `data-site` must be the domain that you added under **Sites**. Subdomains are separate sites. Visits from `localhost` are not counted. |

## Guides

| Guide | What is in it |
| :--- | :--- |
| [Setup](./docs/setup.md) | Emails, automatic deploys, backups, all settings |
| [Tracking](./docs/tracking.md) | Script options, your own visits, missing pages, campaigns, likes and view counts |
| [Dashboard](./docs/dashboard.md) | Periods, filters, search, notes, and exports |
| [AI assistants](./docs/mcp.md) | Connect Claude, ChatGPT, and others with MCP |
| [Metrics and privacy](./docs/metrics.md) | How each number is counted, and what is stored |
| [HTTP API](./docs/api.md) | Every route, for your own code |
| [Upgrading](./docs/upgrading.md) | Database changes between versions |

## What it costs

Nothing, for most personal sites. Cloudflare's free plan allows
[100,000 written and 5 million read database rows a day](https://developers.cloudflare.com/d1/platform/pricing/).
How many page views fit depends on how often you open reports, and on emails:
[see the limits](./docs/metrics.md#limits). Above them you need the paid Workers plan.

## Privacy

Pagepulse sets no cookies, and has no field for the IP address of a visitor. It counts visitors with a hash
that changes every day, so the hash of today does not match the hash of tomorrow. The data is in your own
Cloudflare account.
[Read what is stored](./docs/metrics.md#what-is-stored).

## Local development

```bash
npm ci
npm run dev             # then open http://localhost:5173/dashboard
npm run db:seed:local   # optional, in a second shell: replace all local data with made-up traffic
```

You are signed in as `dev@localhost`; only local runs do this. The script does not count `localhost`, so
use the made-up traffic or [send a view yourself](./docs/api.md#when-nothing-is-counted). The
[MCP server](./docs/mcp.md) is at `http://localhost:5173/mcp`.

Before you open a pull request:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run preview         # builds a deployment without publishing it
```

`npm run build` first bundles the Vue dashboard into `dist/` and embeds it in one generated file, then builds
the Worker. The Worker serves those files only after the Access check. The settings are in
[`cloudflare.config.ts`](./cloudflare.config.ts), for Cloudflare's command line tool
[`cf`](https://developers.cloudflare.com/cf/).

The optional browser tests need Playwright, which `npm ci` does not install. Start the app in one shell, and
run the rest in a second one:

```bash
npm run dev -- --host 127.0.0.1 --port 8896

npm run db:seed:local -- 8896
npm install --no-save playwright && npx playwright install chromium
npx playwright test --config scripts/playwright.config.mjs
```

## License

[MIT](./LICENSE) &copy; [Risan Bagja](https://risanb.com)
