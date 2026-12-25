# Setup

The [README](../README.md#set-it-up) has the steps for a new install. This guide covers the rest: emails,
other ways to deploy, backups, and every setting.

## Emails

Pagepulse can send these emails to one address:

- **Weekly report**: every Monday from 08:00. It has the views, visitors, and likes of the last full week
  for each site, compared with the week before, and the top pages and sources.
- **Traffic spike**: when a site had at least 50 views in the last 24 hours, and at least three times its
  usual day. It looks at the whole site, not at single pages. After one such email, the site is quiet for
  48 hours.
- **Backup problem**: when you use [backups](#backups) and they made no progress for two days. At most one a week.

Sending to your own verified address is free on every Workers plan. Nothing is sent until you finish
these steps:

1. In `cloudflare.config.ts`, change the three values below. If you used the deploy button, change the file in
   your copy on GitHub or GitLab, and Cloudflare deploys it. On your own computer, run `npm run deploy`, or
   `npm run deploy:backups` if you use backups.
   - `REPORT_FROM`: the sender, on a domain in your Cloudflare account, such as `pagepulse@example.com`.
   - `REPORT_TIME_ZONE`: your time zone, such as `Europe/Berlin`.
   - `DASHBOARD_URL`: the address of your dashboard, such as `https://stats.example.com`.
2. Add the sender's domain under **Compute** → **Email Service** → **Email Sending** → **Onboard Domain**.
   Cloudflare adds the DNS records that prove the email is really from you. Without them, the emails can
   land in the spam folder.
3. Add your own address as a
   [destination address](https://developers.cloudflare.com/email-service/configuration/destination-addresses/)
   and open the link that Cloudflare sends you.
4. Store your address as a secret, so that it stays out of the code. In **Workers & Pages** → `pagepulse` →
   **Settings** → **Variables and Secrets**, add a **Secret** with the name `REPORT_EMAIL`.

The Worker checks once an hour. If you have a site, the latest report that was not sent yet arrives with the next check. When
an email cannot be sent, the next check tries again, and the Worker's logs show why. A traffic email is
dropped when the traffic is back to normal by then. To stop all emails, delete
the secret `REPORT_EMAIL`.

### When is a day a spike?

The usual day is the median of the 28 days before, or of the days since the first view when the site is
younger. Days without views count as 0. A site needs 14 days of history first.

## Deploy from your own computer

You need [Node.js](https://nodejs.org) 24 and Git.

1. Get the code, and sign in to Cloudflare:

   ```bash
   git clone https://github.com/risan/pagepulse.git
   cd pagepulse
   npm ci
   npx cf auth login
   ```

   The last command opens your browser. Choose the Cloudflare account that has your domain.

2. Does your account already have a Worker with the name `pagepulse`? Then change `name` in
   `cloudflare.config.ts`. Otherwise the next step replaces that Worker.
3. Deploy. The first deploy creates your database, named `pagepulse-db` after your Worker. Later deploys keep
   using it.

   ```bash
   npm run deploy
   ```

4. [Fix the ID of your database](#fix-the-database-id).

Then continue with [your domain](../README.md#2-add-your-domain).

## Fix the database ID

A deploy asks Cloudflare which database the Worker uses. If Cloudflare does not answer at that moment, the deploy can
connect a new, empty database. Your data is then still in the old one. To rule this out, set the ID once after the
first deploy:

1. In the Cloudflare dashboard, open **Workers & Pages** → `pagepulse` → **Bindings**, and open the database behind
   `DB`. Copy its ID.
2. Does Cloudflare deploy your pushes? Then open **Settings** → **Builds** → **Build variables and secrets**, and add
   a variable with the name `DATABASE_ID` and the ID as its value.
3. Do you deploy from your own computer? Then put the ID into `cloudflare.config.ts`: change
   `process.env.DATABASE_ID` to `'the-id'`.

## Error reports

Off by default. Pagepulse can send its own errors to [Ooops!](https://github.com/risan/ooops), an error tracker
that you host yourself: those of the dashboard, and failed requests, emails and backups in the Worker, which are
otherwise only in its logs. The tracking script on your websites never does this. Quoted text, links, email
addresses and numbers are removed from error messages. A name without quotes is not recognised, so it can be in
a report. When the tracker is on the same Cloudflare zone, Cloudflare adds the IP address of the visitor to the
request of the Worker. Ooops! does not read or store it.

1. In your copy of Pagepulse, replace the files in `web/vendor/ooops`. They belong to one tracker. Empty the
   folder, then run `npm run export:app -- <Pagepulse folder>/web/vendor/ooops` in your Ooops! folder.
2. Set two variables for the build: `VITE_OOOPS_ENDPOINT`, such as `https://errors.example.com/api/ingest`, and
   `VITE_OOOPS_KEY`, the public key of the project. The build adds the address to the Content Security Policy
   of the dashboard. Set them only for production builds. Only a build in Cloudflare sends errors, never one
   from your own computer.
3. For readable stack traces of the dashboard, also set the build secret `OOOPS_UPLOAD_TOKEN`, only for
   production builds. A build of `main` in Cloudflare then uploads the source maps. Every build deletes them. The
   Worker needs none: its code keeps its function names.

## Automatic deploys

With the **Deploy to Cloudflare** button, Cloudflare deploys each push to your copy of the code. To get the
same after a deploy from your own computer:

1. Push the code, with your own `cloudflare.config.ts`, to a repository of yours.
2. In the Cloudflare dashboard, open **Workers & Pages** → `pagepulse` → **Settings** → **Builds** and
   connect the repository. Leave the build command empty, and enter `npm run deploy` as the deploy command.

In both cases, open **Settings** → **Builds** → **Branch control** and turn off **Enable Preview Builds**. The
`isPreview` part of `cloudflare.config.ts` points to the author's test database, so previews of other branches do
not work for you. If you want them, create a second database, put its name and ID there, set
`previewUrls` to `true`, and use the command `npx cf previews deploy`.

When a new version changes the database, [run its migration](./upgrading.md) before you push.

## Backups

Cloudflare can take a D1 database back to any minute of the
[last 7 days, or 30 days on the paid plan](https://developers.cloudflare.com/d1/reference/time-travel/). For
older mistakes, Pagepulse can save a copy every day in R2, Cloudflare's file storage. This is off by default,
because R2 asks for a payment method. Its [first 10 GB are free](https://developers.cloudflare.com/r2/pricing/).

1. In the Cloudflare dashboard, open **R2** and turn it on.
2. Deploy with `npm run deploy:backups` in place of `npm run deploy`. It creates the bucket
   `pagepulse-backups`, named after your Worker. If Cloudflare deploys your pushes, enter this command under
   **Settings** → **Builds** → **Deploy command**, and start a new build.
3. Wait 15 minutes, then look into the bucket. It has one file under `daily` and one under `monthly`.

Cloudflare's free plan allows
[5 timers (Cron Triggers)](https://developers.cloudflare.com/workers/platform/limits/#account-plan-limits) for all
Workers in your account together. Pagepulse uses one for the emails, and one more for the backups. When none is
free, the deploy ends with the error "This account has reached the Workers Free limit of 5 cron triggers". The new
version is then online, but it makes no backups. Remove a timer from another Worker, or use the paid plan. Then deploy
again.

Always deploy with this command from now on. A normal deploy turns the backups off, and the files stay in the
bucket until you delete them. Keep the bucket private: the files hold all your data.

Each file is a compressed copy of the whole database. A new one starts every day at midnight UTC. Pagepulse
keeps the last 14 daily files, and the first file of each of the last 3 months. It leaves out the random values behind the
[visitor hashes](./metrics.md#what-is-stored). With [emails](#emails) on, you get a message when the backups
stop working. The copies are in the same Cloudflare account, so download one sometimes.

Pagepulse saves up to 1,500 rows every 5 minutes, so that it fits in the free plan. A database with 100,000
views needs about 6 hours. Views that arrive in that time can be missing in the file, or only in its totals.
With more than about 430,000 rows, one backup takes longer than a day. It goes on after midnight, and its file
has the date of its first day. The free plan can join the parts of about 1.4 million rows. A larger database needs the
paid plan.

### Restore a backup

A backup goes into a new, empty database. Your current database does not change.

1. Open the bucket in the dashboard and choose a file. Download it to a folder outside the project, because it
   holds all your data. Then unpack it: `gunzip 2026-12-24.sql.gz`.
2. Create a database with a name that you never used before:

   ```bash
   npx cf d1 create --name pagepulse-restored-1
   ```

   If it says that the name exists, stop and choose another one. The answer holds the new database's `uuid`: this
   is its ID.
3. Fill the new database, and count its page views. `cf` cannot load a large file yet, so this step uses
   Cloudflare's older tool, Wrangler. It has its own login:

   ```bash
   npx wrangler login
   npx wrangler d1 info pagepulse-restored-1
   ```

   The second command must show the ID from step 2. If not, you are signed in to another account: stop here.

   ```bash
   npx wrangler d1 execute pagepulse-restored-1 --remote --file ../2026-12-24.sql
   npx wrangler d1 execute pagepulse-restored-1 --remote --command "SELECT count(*) FROM events WHERE type = 'view'"
   ```

4. If the file is older than your last update of Pagepulse, run the
   [database changes](./upgrading.md) since then with the new ID.
5. [Set the new ID](#fix-the-database-id) in place of the old one. Then deploy with `npm run deploy:backups`, or start
   a new build in Cloudflare.

Keep the old database until the dashboard shows what you expect. To go back, set the old ID again. `npx cf d1 list`
shows the IDs of all databases.

## Settings

Add these as a **Secret** in the Cloudflare dashboard, or with
`npx cf workers secrets update <name> --worker pagepulse`. A deploy removes plain-text variables that are not in
`cloudflare.config.ts`.

| Name | What it does |
| :--- | :--- |
| `ACCESS_AUD` | The dashboard accepts only the Access application with this tag. Without it, any Access application on the same hostname can open the dashboard. |
| `MCP_ACCESS_AUD` | The tag of the Access application for [AI assistants](./mcp.md). Without it and `ACCESS_AUD`, they cannot connect. |
| `REPORT_EMAIL` | The address that receives the emails. Without it, no email is sent. |
| `DEFAULT_SITE` | Only for the old `/api/views`, `/api/likes`, and `/api/stats` routes, when a request names no site. The default is `risanb.com`. |

`cloudflare.config.ts` holds everything else the Worker needs: the database, the hourly timer for the emails,
and the [request limits](./api.md#limits). Logs keep errors only. Request
logs are off on purpose, because they would store IP addresses.

## Keep Access on one path

Do not turn on **Enable Cloudflare Access** for the whole Worker. It puts `/script.js` and `/api` behind
the login, and counting stops. Use an application for the path `dashboard`, as in the README, and a second one for
`mcp` if you connect [AI assistants](./mcp.md).

Cloudflare can also give the Worker a `*.workers.dev` address. It is off, because the login page needs your own
domain. To switch it on, change `workersDev` in `cloudflare.config.ts` to `true`.

## Manage sites

**Sites** in the dashboard shows each site's last page view and its views in the last 24 hours. It marks a
site that had no views for more than 48 hours. The gear icon opens the settings of a site:

- **Name**: the name shown in the dashboard and in emails.
- **Public statistics page**: off by default. It opens a page such as
  `https://stats.example.com/public/example.com`, which anyone can read without a login. Your site's name and
  address, and its last 7 days, 30 days, or 12 months are on it: views, visitors, likes, top pages, traffic
  sources, countries, and devices. See [what stays private](./metrics.md#the-public-statistics-page).
- **Public list of popular pages**: off by default. It opens
  [`GET /api/v1/popular`](./api.md#popular-pages) for this site.
- **Remove site**: stops counting and hides the reports. The data stays in the database. Add the domain
  again to bring everything back.

The Worker accepts page views only from pages on the site's own domain, with or without `www.`.
Subdomains are separate sites.
