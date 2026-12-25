import { test, expect } from 'playwright/test';

const base = 'http://127.0.0.1:8896';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const dialog = (page) => page.getByRole('dialog');
const draft = (page) => dialog(page).getByLabel('Note', { exact: true });

test.beforeEach(async ({ context }) => {
  await context.route('**/*', (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== base || request.method() !== 'GET') {
      return route.abort();
    }

    return route.continue();
  });
});

async function start(page, query = 'period=90d') {
  await page.goto(base + '/dashboard?site=example.com&' + query);
  await page.locator('.world-map').waitFor();
}

test('slash respects input and dialog focus, then searches across periods and remembers the result', async ({
  page,
}) => {
  await start(page, 'period=90d&device=desktop');
  const local = page.getByPlaceholder('Search pages');
  const search = page.getByLabel('Page path or slug');
  await local.press('/');
  await expect(local).toHaveValue('/');
  await expect(local).toBeFocused();
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  await button(page, 'Chart notes').click();
  const close = button(dialog(page), 'Close');
  await close.press('/');
  await expect(close).toBeFocused();
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('posts');
  await button(page, 'Next').click();
  await page.locator('.match').first().click();
  await expect(page).toHaveURL(/page=/);
  await expect(page).toHaveURL(/device=desktop/);
  await page.reload();
  await page.getByLabel('Page path or slug').click();
  await expect(page.locator('.match')).toHaveCount(1);
  await button(page, 'Clear history').click();
  await expect(page.locator('.match')).toHaveCount(0);
});

test('zero-view history, exact slugs, storage failure and recovery', async ({ page }) => {
  await start(page, 'period=custom&from=2011-01-01&to=2011-01-02&page=slug:article/');
  await page.getByLabel('Page path or slug').click();
  await expect(page.locator('.match')).toContainText('/article/');
  await page.locator('.match').click();
  await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('slug:article/');
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('Quota exceeded');
    };
  });
  await start(page, 'period=90d&page=another');
  await page.getByLabel('Page path or slug').click();
  await expect(page.locator('.suggestions').getByRole('alert')).toContainText('storage');
  await expect(page.locator('.match')).toHaveCount(1);
  await button(page, 'Clear history').click();
  await expect(page.locator('.match')).toHaveCount(0);
  await expect(page.locator('.suggestions').getByRole('alert')).toHaveCount(0);
});

test('duplicate entries in local history can be cleared', async ({ page }) => {
  await start(page, 'period=7d&page=first');
  await page.getByLabel('Page path or slug').click();
  await expect(page.locator('.match')).toHaveCount(1);
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.startsWith('pagepulse:recent:'));
    const [first] = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify([first, first]));
  });
  await start(page);
  await page.getByLabel('Page path or slug').click();
  await expect(page.locator('.suggestions')).toContainText('Check browser storage');
  await button(page, 'Clear history').click();
  await expect(page.locator('.suggestions')).toContainText('Search paths');
});

test('blocked storage leaves historical search usable', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Blocked');
      },
    }),
  );
  await start(page);
  await page.keyboard.press('/');
  await expect(page.locator('.suggestions')).toContainText('Check browser storage');
  await page.getByLabel('Page path or slug').fill('posts');
  await expect(page.locator('.match').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Chart notes').click();
  await expect(dialog(page)).toContainText('Check browser storage');
});

test('inline page search expands, supports the keyboard and preserves all other filters', async ({ page }) => {
  await start(page, 'period=90d&device=desktop&excludePage=home');
  const input = page.getByLabel('Page path or slug');
  const width = (await input.boundingBox()).width;
  await input.click();
  await expect(dialog(page)).toHaveCount(0);
  await input.fill('css gr');
  await expect(page.locator('#page-options').getByRole('option')).toContainText('understanding-css-grid');
  expect((await input.boundingBox()).width).toBeGreaterThan(width);
  await input.press('Escape');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await input.fill('wrkrs cld');
  await expect(page.locator('#page-options').getByRole('option')).toContainText('cloudflare-workers');
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', 'page-option-0');
  await input.press('Enter');
  await expect(page).toHaveURL(/page=cloudflare-workers-and-d1/);
  expect(new URL(page.url()).searchParams.has('excludePage')).toBe(false);
  await expect(page).toHaveURL(/device=desktop/);
  await expect(page).toHaveURL(/period=90d/);
  await button(page, 'Clear all').click();
  await expect(page.locator('.filter-chips')).toHaveCount(0);
});

test('clearing search keeps focus and restores recent pages or unfiltered rows', async ({ page }) => {
  await start(page, 'period=90d&page=about');
  const search = page.getByLabel('Page path or slug');
  await search.fill('css gr');
  await expect(page.locator('.match').first()).toContainText('understanding-css-grid');
  const clear = button(page, 'Clear page search');
  await clear.click();
  await expect(clear).toHaveCount(0);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(page.locator('.suggestions')).toContainText('Recently viewed');
  await expect(page.locator('.match').first()).toContainText('/about/');
  await search.press('Escape');

  const grid = page.getByPlaceholder('Search pages');
  const about = page.locator('#page-tabpanel').getByText('/about/', { exact: true });
  await expect(about).toBeVisible();
  await grid.fill('something-missing');
  await expect(about).toHaveCount(0);
  const clearGrid = button(page, 'Clear pages search');
  await clearGrid.press('Enter');
  await expect(clearGrid).toHaveCount(0);
  await expect(grid).toBeFocused();
  await expect(grid).toHaveValue('');
  await expect(about).toBeVisible();
});

test('page results distinguish different slugs for the same path', async ({ page }) => {
  await page.route(base + '/dashboard/api/pages?*', (route) =>
    route.fulfill({
      json: {
        pages: [
          { slug: 'blog/hello', path: '/blog/hello/' },
          { slug: 'hello', path: '/blog/hello/' },
        ],
        more: false,
      },
    }),
  );
  await start(page);
  await page.getByLabel('Page path or slug').fill('hello');
  const options = page.locator('.match');
  await expect(options.first()).toHaveText('/blog/hello/');
  await expect(options.last().locator('small')).toHaveText('hello');
  await options.last().click();
  await expect(page).toHaveURL(/page=hello/);
});

test('calendar drafts, previews and applies inclusive ranges without a modal', async ({ page }) => {
  await start(page, 'period=7d&back=1&device=desktop');
  await button(page, 'Custom dates').click();
  const picker = page.locator('.range-picker');
  await expect(picker).toContainText('7 days');
  await expect(page.locator('.report-meta')).not.toHaveAttribute('inert');
  await picker.getByLabel('Year', { exact: true }).selectOption('2024');
  await picker.getByLabel('Month', { exact: true }).selectOption('2');
  const day = (date) => picker.locator('[data-value="' + date + '"]');
  await day('2024-02-28').click();
  await expect(button(page, 'Apply dates')).toBeDisabled();
  await day('2024-03-01').hover();
  await expect(day('2024-02-29')).toHaveAttribute('data-highlighted');
  await day('2024-03-01').click();
  await expect(picker).toContainText('3 days');
  await button(page, 'Apply dates').click();
  await expect(page).toHaveURL(/period=custom/);
  const params = new URL(page.url()).searchParams;
  expect(Object.fromEntries(params)).toMatchObject({ from: '2024-02-28', to: '2024-03-01', device: 'desktop' });
  expect(params.has('back')).toBe(false);
  await expect(page.locator('.date-field')).toContainText('Feb 28');
  await page.locator('.date-field').click();
  await day('2024-03-03').click();
  await day('2024-03-03').click();
  await expect(picker).toContainText('1 day');
  await button(page, 'Cancel').click();
  await page.locator('.date-field').click();
  await expect(picker).toContainText('3 days');
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
});

test('keyboard can select one day and the calendar stops at 366 inclusive days', async ({ page }) => {
  await start(page);
  await button(page, 'Custom dates').click();
  const picker = page.locator('.range-picker');
  await picker.getByLabel('Year', { exact: true }).selectOption('2024');
  await picker.getByLabel('Month', { exact: true }).selectOption('1');
  const first = picker.locator('[data-value="2024-01-01"]');
  await first.press('Enter');
  await expect(button(page, 'Apply dates')).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(picker).toContainText('1 day');
  await first.click();
  await picker.getByLabel('Month', { exact: true }).selectOption('12');
  await expect(picker.locator('[data-value="2025-01-01"]')).toHaveAttribute('aria-disabled', 'true');
  await picker.locator('[data-value="2024-12-31"]').click();
  await expect(picker).toContainText('366 days');
  await expect(button(page, 'Apply dates')).toBeEnabled();
});

test('previous month keeps the first in-range day keyboard accessible', async ({ page }) => {
  await start(page);
  await button(page, 'Custom dates').click();
  const picker = page.locator('.range-picker');
  const year = picker.getByLabel('Year', { exact: true });
  const month = picker.getByLabel('Month', { exact: true });
  await year.selectOption('2025');
  await month.selectOption('6');
  await picker.locator('[data-value="2025-06-15"]').click();
  await month.selectOption('7');
  await year.selectOption('2024');
  await button(page, 'Previous month').click();
  await button(page, 'Next month').press('Tab');
  const earliest = picker.locator('[data-value="2024-06-15"]');
  await expect(earliest).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(picker).toContainText('366 days');
});

test('narrow toolbar keeps the inline controls and popup panels inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await start(page, 'period=90d&device=desktop&country=ID');
  await expect(page.getByRole('button', { name: /^Refresh\. Updated (just now|.* ago)$/ })).toBeVisible();
  const controls = page.locator('.report-meta button, .finder input');
  for (const el of await controls.all()) {
    await expect(el).toHaveCSS('height', '30px');
  }

  await page.locator('.date-field').click();
  const picker = page.locator('.range-picker');
  await expect(picker).toBeInViewport({ ratio: 1 });
  expect((await picker.boundingBox()).width).toBeLessThanOrEqual(280);
  await expect(button(page, 'Apply dates')).toHaveCSS('height', '27px');
  await expect(button(page, 'Cancel')).toHaveCSS('height', '27px');
  await expect(button(page, 'Next month')).toBeDisabled();
  await page.locator('.date-field').click();
  await page.getByLabel('Page path or slug').click();
  await expect(picker).toHaveCount(0);
  await expect(page.locator('.suggestions')).toBeInViewport({ ratio: 1 });
  await page.locator('.date-tools').click({ position: { x: 1, y: 1 } });
  await expect(page.locator('.suggestions')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('notes survive concurrent additions, edits and a stale draft during removal', async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await start(tab, 'period=7d');
    await button(tab, 'Chart notes').click();
    await draft(tab).fill(tab === page ? 'Release' : 'Announcement');
  }

  await Promise.all([button(page, 'Add note').click(), button(other, 'Add note').click()]);
  await expect(dialog(page).locator('li')).toHaveCount(2);
  await button(page, 'Edit Release').click();
  await draft(page).fill('Release day');
  await button(page, 'Save changes').click();
  await button(other, 'Edit Release day').click();
  await draft(other).fill('Unpublished revision');
  await button(page, 'Remove Release day').click();
  await button(page, 'Remove').click();
  await expect(dialog(other).getByRole('alert')).toContainText('another tab');
  await expect(draft(other)).toHaveValue('Unpublished revision');
  await expect(button(other, 'Add note')).toBeDisabled();
  await page.reload();
  await page.locator('.note-list summary').click();
  await expect(page.locator('.note-list')).toContainText('Announcement');
  await expect(page.locator('.note-list')).not.toContainText('Release');
  await page.locator('.chart-canvas').focus();
  for (let day = 1; day < 7; day++) {
    await page.keyboard.press('ArrowRight');
  }

  await expect(page.locator('.chart-note')).toContainText('Announcement');
});

test('site chooser and Sites navigation retain stepped filters', async ({ page }) => {
  const filters = { period: '7d', back: '1', device: 'desktop', utm_medium: 'email', excludeCountry: 'ID' };
  await start(page, new URLSearchParams(filters).toString());
  await page.getByLabel('Choose a site').click();
  await page.getByRole('option', { name: /Docs/ }).click();
  await expect(page).toHaveURL(/site=docs.example.com/);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject(filters);
  await page.getByRole('link', { name: 'Sites', exact: true }).click();
  await button(page, 'View stats for Example blog').click();
  await expect(page).toHaveURL(/site=example.com/);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject(filters);
});

test('empty reports keep custom dates and metric through site setup', async ({ page }) => {
  const filters = { period: 'custom', from: '2011-01-01', to: '2011-01-02', metric: 'visitors' };
  await page.goto(base + '/dashboard?site=example.com&' + new URLSearchParams(filters));
  await page.getByRole('link', { name: 'Review site setup' }).click();
  await button(page, 'View stats for Docs').click();
  await expect(page).toHaveURL(/site=docs.example.com/);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject(filters);
});

test('missing pages stay visible without data, and do not claim zero while a filter is on', async ({ page }) => {
  const card = page.getByRole('region', { name: 'Missing pages' });
  await page.goto(base + '/dashboard?site=docs.example.com');
  await expect(card).toContainText('No missing pages in this period.');
  await page.goto(base + '/dashboard?site=example.com&period=90d');
  await expect(card).toContainText('No missing pages in this period.');
  await expect(card).toContainText('0 visits');
  await page.goto(base + '/dashboard?site=example.com&period=90d&device=desktop');
  await expect(card).toContainText('Clear all filters to see them.');
  await expect(card.getByRole('button', { name: 'View data' })).toHaveCount(0);
  await expect(card).toContainText('—');
});

test('all projects show one report, with the site in front of each page', async ({ page }) => {
  await start(page, 'period=90d&page=index');
  const picker = page.getByRole('combobox', { name: 'Choose a site' });
  await picker.click();
  await page.getByRole('option', { name: 'All projects' }).click();
  await expect(page).toHaveURL(/site=all/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(picker).toContainText('2 sites');
  const pages = page.getByRole('region', { name: 'Pages', exact: true });
  await pages
    .getByRole('button', { name: /example\.com\/posts\// })
    .first()
    .click();
  await expect.poll(() => new URL(page.url()).searchParams.get('page')).toMatch(/^slug:example\.com\/[a-z]/);
  await expect(page.locator('.filter-chip').first()).toContainText('example.com/');
  await expect(page.locator('.filter-chip').first()).not.toContainText('/example.com');
  await page.reload();
  await page.getByLabel('Page path or slug').click();
  await expect(page.locator('.match')).toContainText('example.com/posts/');
  await picker.click();
  await page.getByRole('option', { name: 'Docs' }).click();
  await expect(page).toHaveURL(/site=docs\.example\.com/);
  await expect(page).not.toHaveURL(/page=/);

  await page.route(base + '/dashboard/api/sites', async (route) => {
    const response = await route.fetch();
    const { sites } = await response.json();
    await route.fulfill({ json: { sites: sites.slice(0, 1) } });
  });
  await page.goto(base + '/dashboard?site=all&page=slug:example.com/a&excludePage=example.com/b');
  await expect(page).not.toHaveURL(/site=all/);
  await expect(page).not.toHaveURL(/page=/i);
});

/** Answers the report over all projects with these rows. */
async function setProjects(page, change) {
  await page.route(base + '/dashboard/api/breakdown?*site=all*', async (route) => {
    const report = await (await route.fetch()).json();
    await route.fulfill({ json: { ...report, ...change(report) } });
  });
}

test('the list of projects shows their numbers and opens one with the same period and filters', async ({ page }) => {
  await start(page, 'period=90d');
  const card = page.getByRole('region', { name: 'Projects' });
  await expect(page.getByRole('region', { name: 'Pages', exact: true })).toContainText('%');
  await expect(card).toHaveCount(0);
  await setProjects(page, (report) => ({
    projects: [
      { ...report.projects[0], visitors: 12, views: 34, previous_views: 17 },
      { ...report.projects[1], visitors: 5, views: 6, previous_views: 8 },
      { id: 'new.example.com', name: '', domain: 'new.example.com', visitors: 1, views: 2, previous_views: 0 },
    ],
  }));
  await page.goto(base + '/dashboard?site=all&period=90d&device=desktop&page=slug:example.com/home');
  await expect(card.getByRole('row')).toHaveText([
    /Project.*Visitors.*Views.*Change/,
    /Example blog.*example\.com.*12.*34.*\+100%/,
    /Docs.*docs\.example\.com.*5.*6.*-25%/,
    /new\.example\.com.*1.*2.*New/,
  ]);
  await card.getByRole('button', { name: 'View data' }).click();
  await expect(dialog(page)).toContainText('Docs (docs.example.com)');
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: /^Docs/ }).click();
  await expect(page).toHaveURL(/site=docs\.example\.com/);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({ period: '90d', device: 'desktop' });
  await expect(page).not.toHaveURL(/page=/);
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.goto(base + '/dashboard?site=all&period=all');
  await expect(card.getByRole('row').nth(1)).toContainText('—');
});

test('projects stay listed without any views, and one that this page does not know yet opens', async ({ page }) => {
  const added = { id: 'new.example.com', name: 'New', domain: 'new.example.com' };
  let known = false;
  await page.route(base + '/dashboard/api/sites', async (route) => {
    const { sites } = await (await route.fetch()).json();
    await route.fulfill({ json: { sites: known ? [...sites, { ...sites[0], ...added }] : sites } });
  });
  await setProjects(page, ({ summary, previous, projects }) => ({
    summary: { ...summary, views: 0 },
    previous: { ...previous, views: 0 },
    projects: [...projects, added].map((row) => ({ ...row, visitors: 0, views: 0, previous_views: 0 })),
  }));
  await page.goto(base + '/dashboard?site=all&period=7d');
  await expect(page.getByText('No page views in this period')).toBeVisible();
  const project = page.getByRole('region', { name: 'Projects' }).getByRole('button', { name: /^New/ });
  const reloaded = page.waitForResponse(/api\/breakdown\?/);
  await project.click();
  await reloaded;
  await expect(page).toHaveURL(/site=all/);
  known = true;
  await project.click();
  await expect(page).toHaveURL(/site=new\.example\.com/);
});

test('keyboard cannot open stale quality data while the filtered report is pending', async ({ page }) => {
  await start(page);
  await page.locator('#source-tab-campaigns').click();
  const { promise, resolve } = Promise.withResolvers();
  await page.route(base + '/dashboard/api/breakdown?*', async (route) => {
    await promise;
    await route.fallback();
  });
  await button(page, 'UTM filters').click();
  await dialog(page).getByLabel('Medium', { exact: true }).fill('email');
  await button(page, 'Apply filters').click();
  try {
    await expect(page.locator('.loading-inline')).toBeVisible();
    await expect(page.locator('.dashboard-stack')).toHaveJSProperty('inert', true);
    await page.locator('[aria-label="Traffic quality"]').focus();
    await expect(page.locator('[aria-label="Traffic quality"]')).not.toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveCount(0);
  } finally {
    resolve();
  }

  await expect(page.locator('.loading-inline')).toHaveCount(0);
  await button(page, 'Traffic quality').press('Enter');
  await expect(dialog(page).locator('.analytics-grid-body')).toBeVisible();
});

test('a failed refresh keeps the report, and a failed filter does not show the numbers of another one', async ({
  page,
}) => {
  await start(page);
  await expect(page).toHaveTitle('example.com · Pagepulse');
  const url = base + '/dashboard/api/breakdown?*';
  const fail = (route) => route.fulfill({ status: 500, json: { error: 'Database is busy.' } });
  const visitors = page.getByRole('button', { name: /^Visitors:/ });
  const alert = page.locator('.error-panel');
  await page.route(url, fail);
  await page.getByRole('button', { name: /^Refresh/ }).click();
  await expect(alert).toContainText('Database is busy.');
  await expect(visitors).toBeVisible();
  await page.getByRole('link', { name: '7d', exact: true }).click();
  await expect(page).toHaveURL(/period=7d/);
  await expect(alert).toContainText('Database is busy.');
  await expect(visitors).toHaveCount(0);
  await page.unroute(url, fail);
  await button(page, 'Try again').click();
  await expect(visitors).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test('denied clipboard preserves an explicit low-coverage metric on reopening a link', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.route(base + '/dashboard/api/breakdown?*', async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const json = await response.json();
    json.summary.visitors = 1;
    json.summary.views_per_visitor = 1;
    json.visitor_views = 1;
    await route.fulfill({ json });
  });
  await start(page);
  const visitors = page.getByRole('button', { name: /^Visitors:/ });
  await expect(visitors).toHaveAttribute('aria-pressed', 'false');
  await visitors.click();
  await button(page, 'Copy report link').click();
  const link = await dialog(page).getByLabel('Report link').inputValue();
  expect(new URL(link).searchParams.get('metric')).toBe('visitors');
  await page.goto(link);
  await expect(visitors).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.activity-panel')).toContainText('Visitors over time');
});

test('the arrow keys move between the tabs of the sources', async ({ page }) => {
  await start(page);
  const tabs = page.locator('[id^=source-tab-]');
  const last = (await tabs.count()) - 1;
  await tabs.first().focus();
  for (const [key, index] of [
    ['ArrowRight', 1],
    ['End', last],
    ['ArrowRight', 0],
    ['ArrowLeft', last],
    ['Home', 0],
  ]) {
    await page.keyboard.press(key);
    await expect(tabs.nth(index)).toBeFocused();
    await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true');
  }
});

test('a phone shows the whole day in the heatmap, and names the columns of a campaign', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await start(page);
  const colors = await page
    .locator('.heatmap-hour-heading')
    .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).color === 'rgba(0, 0, 0, 0)'));
  expect(colors).toEqual(Array.from({ length: 24 }, (_, hour) => hour % 3 !== 0));
  const card = await page.locator('.heatmap-content').boundingBox();
  const lastHour = await page.locator('.heatmap-hour-heading').last().boundingBox();
  expect(lastHour.x + lastHour.width).toBeLessThanOrEqual(card.x + card.width);

  const label = (cell) => cell.evaluate((element) => getComputedStyle(element, '::before').display !== 'none');
  const first = page.locator('#source-tabpanel .analytics-grid-body .analytics-grid-first-cell').first();
  expect(await label(first)).toBe(false);
  await page.locator('#source-tab-campaigns').click();
  await expect(page.locator('#source-tab-campaigns')).toHaveAttribute('aria-selected', 'true');
  expect(await label(first)).toBe(true);
});

test('the list of sites shows the local day, and sorts by it', async ({ page }) => {
  const site = (id, created_at) => ({ id, name: id, domain: id + '.example', created_at, popular: 0, public_stats: 0 });
  const sites = [site('b', '2026-12-01 20:00:00'), site('a', '2027-01-05 01:00:00'), site('c', '2026-02-03 01:00:00')];
  await page.route(base + '/dashboard/api/sites', (route) => route.fulfill({ json: { sites } }));
  await page.goto(base + '/dashboard/sites');
  await page.getByRole('button', { name: 'Sort by Added' }).click();
  // In Jakarta, 20:00 UTC is already the next day.
  await expect(page.locator('.analytics-grid-body [data-label=Added]')).toHaveText([
    'Jan 5, 2027',
    'Dec 2, 2026',
    'Feb 3, 2026',
  ]);
});

/** The controls with an area for the tap below 44 px, and the pairs that share a part of it. */
function tapProblems(page, scope = 'body', narrow = '.day') {
  return page.locator(scope).evaluate((root, narrow) => {
    const controls = [];
    const list = (element) =>
      element && (/auto|scroll/.test(getComputedStyle(element).overflowY) ? element : list(element.parentElement));
    const name = (element) => element.getAttribute('aria-label') || element.textContent.trim() || element.className;
    for (const element of root.querySelectorAll(
      'button, select, input, summary, [role=option], .day, .brand, .nav-link, .sign-out, .period-tab, .site-domain-link, .address',
    )) {
      const box = element.getBoundingClientRect();
      if (!element.checkVisibility({ visibilityProperty: true }) || element.matches('[type=checkbox]') || !box.width) {
        continue;
      }

      const area = getComputedStyle(element, '::after');
      const [w, h] = area.position === 'absolute' ? [parseFloat(area.width), parseFloat(area.height)] : [0, 0];
      const width = Math.max(box.width, w);
      const height = Math.max(box.height, h);
      controls.push({ element, width, height, x: box.x + box.width / 2, y: box.y + box.height / 2 });
    }

    const small = controls
      .filter(({ element, width, height }) => height < 43.9 || (width < 43.9 && !element.matches(narrow)))
      .map(({ element, width, height }) => `${name(element)} ${width}x${height}`);
    const shared = controls.flatMap((a, index) =>
      controls.slice(index + 1).flatMap((b) => {
        const inside = a.element.contains(b.element) || b.element.contains(a.element);
        const clear = a.element.matches('input') && b.element.matches('.search-clear');
        // A row that is scrolled out of its list has no area on the screen.
        const apart = list(a.element) !== list(b.element);
        const overlap =
          Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 0.6 && Math.abs(a.y - b.y) < (a.height + b.height) / 2 - 0.6;
        return overlap && !inside && !clear && !apart ? [`${name(a.element)} / ${name(b.element)}`] : [];
      }),
    );
    return { small, shared, tooWide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  }, narrow);
}

const good = { small: [], shared: [], tooWide: 0 };
for (const [width, narrow] of [
  // Seven days and seven periods of 44 px do not fit in the narrowest screen.
  [320, '.day, .period-tab'],
  [390, '.day'],
  [820, '.day'],
  [1280, '.day'],
]) {
  test.describe(`on a touch screen of ${width} px`, () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width, height: 900 } });

    test('each control of the report has its own area, large enough for a finger', async ({ page }) => {
      await start(page, 'period=30d&device=mobile');
      await expect(page.locator('.row-action').first()).toBeVisible();
      expect(await tapProblems(page, 'body', narrow)).toEqual(good);

      const row = page.locator('.audience-table-row').first();
      await row.locator('.row-action').first().focus();
      await expect(row.locator('.audience-row-name-cell')).toHaveCSS('padding-right', '96px');

      await page.getByLabel('Page path or slug').fill('css-grid');
      await expect(page.locator('.match')).toHaveCount(1);
      expect(await tapProblems(page, '.finder')).toEqual(good);
      await page.keyboard.press('Escape');

      await page.locator('.grid-pager-size-trigger').first().click();
      expect(await tapProblems(page, '[role=listbox]:visible')).toEqual(good);
      await page.keyboard.press('Escape');

      await button(page, 'Custom dates').click();
      await expect(page.locator('.day').first()).toBeVisible();
      expect(await tapProblems(page, '[role=dialog]:visible')).toEqual(good);
      await page.keyboard.press('Escape');

      await page.locator('#source-tabpanel').getByRole('button', { name: 'View data' }).click();
      expect(await tapProblems(page, 'dialog[open]')).toEqual(good);
    });

    test('each control of the sites has its own area, large enough for a finger', async ({ page }) => {
      await page.goto(base + '/dashboard/sites?site=example.com');
      await expect(page.locator('.site-domain-link').first()).toBeVisible();
      expect(await tapProblems(page)).toEqual(good);
      await page
        .getByRole('button', { name: /^Settings for/ })
        .first()
        .click();
      expect(await tapProblems(page, 'dialog[open]')).toEqual(good);
    });
  });
}

test('audience sorts before pagination and the mobile report fits', async ({ page }) => {
  await start(page);
  for (const kind of ['country', 'city', 'browser', 'os']) {
    const card = page.locator('[aria-labelledby=audience-grid-' + kind + '-heading]');
    const order = card.locator('select.audience-sort');
    await order.selectOption('az');
    const names = card.locator('.audience-row-label');
    const values = await names.allTextContents();
    if (kind === 'country') {
      await card.getByRole('button', { name: /^Next .* page$/ }).click();
      await expect(card.locator('.audience-row-rank').first()).toHaveText('11');
      values.push(...(await names.allTextContents()));
    }

    expect(values).toEqual([...values].sort((a, b) => a.localeCompare(b)));
    await order.selectOption('least');
    await expect(card.locator('.audience-row-rank').first()).toHaveText('01');
    const views = (await card.locator('.audience-row-count').allTextContents()).map((value) =>
      Number(value.replaceAll(',', '')),
    );
    expect(views).toEqual([...views].sort((a, b) => a - b));
  }

  await page.setViewportSize({ width: 320, height: 850 });
  await page.locator('#source-tab-campaigns').click();
  await button(page, 'Traffic quality').click();
  await expect(dialog(page).locator('.analytics-grid-body')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
