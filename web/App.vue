<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  LogOutIcon,
  PanelsTopLeftIcon,
  CalendarDaysIcon,
  XIcon,
  FunnelXIcon,
} from '@lucide/vue';
import { TooltipProvider } from 'reka-ui';
import CustomDates from './components/CustomDates.vue';
import Projects from './Projects.vue';
import MissingPages from './components/MissingPages.vue';
import CopyReport from './components/CopyReport.vue';
import PageFinder from './components/PageFinder.vue';
import SavedFilters from './components/SavedFilters.vue';
import type { Filters } from './saved-filters';
import { ALL_SITES } from '../src/all-sites';
import { api } from './api';
import SiteSelect from './SiteSelect.vue';
import {
  BREAKDOWN_FILTER_KEYS,
  breakdownRequestKey,
  buildBreakdownUrl,
  buildLiveUrl,
  clearBreakdownFilters,
  createRequestSequence,
  elapsedLabel,
  normalizedPeriod,
  stepPeriod,
  patchQuery,
  queryString,
} from './dashboard-data';
import type { Breakdown, Period, Site } from '../src/types';
import './style.css';

interface SitesResponse {
  sites: Site[];
}

interface MeResponse {
  email?: string;
}

const route = useRoute();
const router = useRouter();
const periods: { key: Period; label: string }[] = [
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
  { key: '30d', label: '30d' },
  { key: '90d', label: '90d' },
  { key: '12mo', label: '12mo' },
  { key: 'all', label: 'All' },
];
const periodWords: Record<Period, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  '12mo': 'Last 12 months',
  all: 'All time',
  custom: 'Custom dates',
};
const channelNames: Record<string, string> = {
  direct: 'Direct',
  search: 'Search',
  social: 'Social',
  ai: 'AI assistants',
  campaign: 'Campaigns',
  other: 'Other websites',
  internal: 'Internal',
};
type ReportFilterKey = (typeof BREAKDOWN_FILTER_KEYS)[number];

const filterLabels: Record<ReportFilterKey, string> = {
  page: 'Page',
  utm_source: 'UTM source',
  utm_medium: 'UTM medium',
  utm_campaign: 'UTM campaign',
  channel: 'Channel',
  referrer: 'Source',
  device: 'Device',
  browser: 'Browser',
  os: 'OS',
  country: 'Country',
  city: 'City',
  excludePage: 'Excluded page',
  excludeChannel: 'Excluded channel',
  excludeReferrer: 'Excluded source',
  excludeDevice: 'Excluded device',
  excludeBrowser: 'Excluded browser',
  excludeOs: 'Excluded OS',
  excludeCountry: 'Excluded country',
  excludeCity: 'Excluded city',
};
const filterKeys = BREAKDOWN_FILTER_KEYS;
const requestSequence = createRequestSequence();
const siteRequests = createRequestSequence();
const numberFormatter = new Intl.NumberFormat('en-US');

const sites = ref<Site[]>([]);
const email = ref<string | null>(null);
const data = ref<Breakdown | null>(null);
const ready = ref(false);
const loading = ref(false);
const loadError = ref<string | null>(null);
const shellError = ref<string | null>(null);
const dataLoadedAt = ref<number | null>(null);
const currentTime = ref(Date.now());
let clockTimer: number | null = null;
const liveCount = ref<{ url: string; live: number | null } | null>(null);
const liveSequence = createRequestSequence();
let liveTimer: number | null = null;

const sitesLocation = computed(() => ({ path: '/dashboard/sites', query: patchQuery(route.query, { view: null }) }));
// Only the count for the filters in the address, never the one of the report shown before.
const live = computed(() => (liveCount.value?.url === buildLiveUrl(route.query) ? liveCount.value.live : null));
const isSitesPage = computed(() => route.path === '/dashboard/sites');
const isDashboardPage = computed(() => route.path === '/dashboard');
const currentPeriod = computed(() => normalizedPeriod(route.query));
const activeSite = computed(() => {
  const value = queryString(route.query, 'site');
  if (value === ALL_SITES && sites.value.length > 1) {
    return { id: ALL_SITES, title: 'All projects' };
  }

  const site = sites.value.find((item) => item.id === value) ?? sites.value.find((item) => item.domain === value);
  return site ? { id: site.id, title: site.domain } : null;
});
const reportFilters = computed(() => {
  const filters: { key: ReportFilterKey; label: string }[] = [];

  for (const key of filterKeys) {
    const value = queryString(route.query, key);

    if (value) {
      filters.push({ key, label: `${filterLabels[key]}: ${displayFilterValue(key, value)}` });
    }
  }

  return filters;
});
const noReportData = computed(() =>
  Boolean(
    data.value &&
    data.value.page === null &&
    reportFilters.value.length === 0 &&
    data.value.summary.views === 0 &&
    data.value.previous.views === 0,
  ),
);
const prevStep = computed(() => data.value && stepPeriod(data.value, route.query, -1, new Date(currentTime.value)));
const nextStep = computed(() => data.value && stepPeriod(data.value, route.query, 1, new Date(currentTime.value)));
const reportRange = computed(() => {
  if (!data.value) {
    return '';
  }

  // The API uses a fixed offset even across daylight-saving transitions.
  const shift = data.value.tz_offset * 60_000;
  const from = new Date(Date.parse(data.value.range.from) + shift);
  const end = Date.parse(data.value.range.to) + shift;
  const to = new Date(end - (data.value.ongoing ? 0 : 1));
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const year = to.getUTCFullYear();

  if (from.getUTCFullYear() === year && from.getUTCMonth() === to.getUTCMonth()) {
    const tail = from.getUTCDate() === to.getUTCDate() ? '' : '–' + to.getUTCDate();
    return `${monthDay.format(from)}${tail}, ${year}`;
  }

  if (from.getUTCFullYear() === year) {
    return `${monthDay.format(from)} – ${monthDay.format(to)}, ${year}`;
  }

  return `${monthDay.format(from)}, ${from.getUTCFullYear()} – ${monthDay.format(to)}, ${year}`;
});
const updatedAt = computed(() => {
  if (!data.value || dataLoadedAt.value === null) {
    return '';
  }

  return elapsedLabel(currentTime.value - dataLoadedAt.value);
});

function localTimezoneOffset(): number {
  return -new Date().getTimezoneOffset();
}

function displayFilterValue(key: ReportFilterKey, value: string): string {
  if (key === 'page' || key === 'excludePage') {
    const slug = value.replace(/^slug:/, '');
    // Over all projects, it starts with the name of the site.
    return slug.startsWith('/') || activeSite.value?.id === ALL_SITES ? slug : '/' + slug;
  }

  if (key === 'channel' || key === 'excludeChannel') {
    return channelNames[value] ?? value;
  }

  if (key === 'country' || key === 'excludeCountry') {
    return countryName(value);
  }

  if (key === 'city' || key === 'excludeCity') {
    const separator = value.indexOf(':');
    if (separator >= 0) {
      const city = value.slice(separator + 1);
      if (city) {
        return `${city}, ${countryName(value.slice(0, separator))}`;
      }
    }
  }

  if (key === 'excludeReferrer') {
    const separator = value.indexOf(':');
    if (separator >= 0) {
      const channel = channelNames[value.slice(0, separator)] ?? value.slice(0, separator);
      return `${value.slice(separator + 1)} (${channel})`;
    }
  }

  return value;
}

function countryName(code: string): string {
  const normalized = code.toUpperCase();
  if (normalized === 'T1') {
    return 'Tor network';
  }

  if (!/^[A-Z]{2}$/.test(normalized)) {
    return code;
  }

  return new Intl.DisplayNames(['en'], { type: 'region' }).of(normalized) ?? normalized;
}

/** The names of pages differ between one site and all projects, so filters on them cannot stay. */
function siteQuery(siteId: string) {
  const patch: Record<string, string | null> = { site: siteId, view: null };
  if ((siteId === ALL_SITES) !== (queryString(route.query, 'site') === ALL_SITES)) {
    patch.page = null;
    patch.excludePage = null;
  }

  return patchQuery(route.query, patch);
}

function siteQueryIsCanonical(): boolean {
  const requestedSite = queryString(route.query, 'site');

  if (sites.value.length === 0) {
    if (!isSitesPage.value) {
      void router.replace(sitesLocation.value);
    }

    return false;
  }

  const selected = activeSite.value ?? sites.value[0];

  if (requestedSite !== selected.id) {
    void router.replace({ path: '/dashboard', query: siteQuery(selected.id) });
    return false;
  }

  return true;
}

async function loadBreakdown(): Promise<void> {
  if (!isDashboardPage.value || !siteQueryIsCanonical()) {
    return;
  }

  if (data.value && data.value.site !== activeSite.value?.id) {
    data.value = null;
    dataLoadedAt.value = null;
  }

  void loadLive();
  const request = requestSequence.begin();
  loading.value = true;
  loadError.value = null;

  try {
    const breakdown = await api<Breakdown>(buildBreakdownUrl(route.query, localTimezoneOffset()));

    if (!requestSequence.isCurrent(request)) {
      return;
    }

    data.value = breakdown;
    const generated = Date.parse(breakdown.generated_at);
    dataLoadedAt.value = Number.isFinite(generated) ? generated : Date.now();
    loading.value = false;
  } catch (error) {
    if (!requestSequence.isCurrent(request)) {
      return;
    }

    data.value = null;
    dataLoadedAt.value = null;
    loading.value = false;
    loadError.value = error instanceof Error ? error.message : 'Could not load the dashboard data.';
  }
}

async function loadLive(): Promise<void> {
  if (!isDashboardPage.value || !activeSite.value) {
    return;
  }

  const request = liveSequence.begin();
  const url = buildLiveUrl(route.query);
  let count: number | null = null;
  try {
    count = (await api<{ live: number }>(url)).live;
  } catch {
    // The report shows its own error; here an unknown count is only hidden.
  }

  if (liveSequence.isCurrent(request)) {
    liveCount.value = { url, live: count };
  }
}

function refreshLiveWhenVisible() {
  if (document.visibilityState === 'visible') {
    void loadLive();
  }
}

async function initialize(): Promise<void> {
  const request = requestSequence.begin();

  try {
    const [me, siteResponse] = await Promise.all([
      api<MeResponse>('/dashboard/api/me'),
      api<SitesResponse>('/dashboard/api/sites'),
    ]);

    if (!requestSequence.isCurrent(request)) {
      return;
    }

    email.value = me.email || null;
    sites.value = [...siteResponse.sites].sort((left, right) => left.domain.localeCompare(right.domain));
    ready.value = true;

    if (!isSitesPage.value && siteQueryIsCanonical()) {
      await loadBreakdown();
    }
  } catch (error) {
    if (!requestSequence.isCurrent(request)) {
      return;
    }

    ready.value = true;
    shellError.value = error instanceof Error ? error.message : 'Could not load the dashboard.';
  }
}

function updateFilter(patch: Record<string, string | null>) {
  // Page selections carry stored slugs. A leading or trailing slash would otherwise be parsed as a pasted path.
  // Over all projects, every name looks like a path.
  if (patch.page && (activeSite.value?.id === ALL_SITES || patch.page.startsWith('/') || patch.page.endsWith('/'))) {
    patch = { ...patch, page: 'slug:' + patch.page };
  }

  const query = patchQuery(route.query, patch);
  const metricOnly = Object.keys(patch).length === 1 && Object.hasOwn(patch, 'metric');
  const navigation = { path: route.path, query };

  if (metricOnly) {
    void router.replace(navigation);
    return;
  }

  void router.push(navigation);
}

function clearFilter(filter: { key: ReportFilterKey }) {
  const patch: Record<string, string | null> = { [filter.key]: null };
  if (filter.key === 'channel') {
    patch.referrer = null;
  }

  updateFilter(patch);
}

function describeFilters(filters: Filters): string {
  return filterKeys
    .flatMap((key) => {
      const value = filters[key];
      return value ? [`${filterLabels[key]}: ${displayFilterValue(key, value)}`] : [];
    })
    .join(' · ');
}

function applyFilters(filters: Filters) {
  void router.push({ path: route.path, query: { ...clearBreakdownFilters(route.query), ...filters } });
}

function clearAllFilters() {
  void router.push({ path: route.path, query: clearBreakdownFilters(route.query) });
}

async function selectSite(siteId: string) {
  // The report can list a project that was added in another tab, after this page read the sites.
  if (siteId !== ALL_SITES && !sites.value.some((site) => site.id === siteId)) {
    await reloadSites().catch(() => {});
    if (!sites.value.some((site) => site.id === siteId)) {
      void loadBreakdown();
      return;
    }
  }

  void router.push({ path: '/dashboard', query: siteQuery(siteId) });
}

function addSite(site: Site) {
  sites.value = [...sites.value.filter((current) => current.id !== site.id), site].sort((left, right) =>
    left.domain.localeCompare(right.domain),
  );
  void router.replace({ path: '/dashboard/sites', query: siteQuery(site.id) });
  // The new site is already in the list, so a failure here loses nothing.
  void reloadSites().catch(() => {});
}

let latestSites: Promise<void> = Promise.resolve();

/**
 * Reads the list again after each change, because the answers of two changes can arrive in any order.
 * Resolves only when the newest list is shown.
 */
function reloadSites(): Promise<void> {
  latestSites = readSites(siteRequests.begin());
  return latestSites;
}

async function readSites(request: number): Promise<void> {
  const response = await api<SitesResponse>('/dashboard/api/sites');
  if (!siteRequests.isCurrent(request)) {
    return latestSites;
  }

  sites.value = response.sites;
  const selected = queryString(route.query, 'site');
  if (selected && selected !== ALL_SITES && !response.sites.some((site) => site.id === selected)) {
    void router.replace({ path: route.path, query: patchQuery(route.query, { site: null }) });
  }
}

function retryLoad() {
  if (shellError.value) {
    window.location.reload();
    return;
  }

  void loadBreakdown();
}

const reportKey = computed(() => `${route.path}?${breakdownRequestKey(route.query)}`);

watch(
  reportKey,
  () => {
    if (!ready.value) {
      return;
    }

    shellError.value = null;

    if (!isDashboardPage.value) {
      requestSequence.invalidate();
      loading.value = false;
      data.value = null;
      loadError.value = null;
      return;
    }

    void loadBreakdown();
  },
  { flush: 'post' },
);

onMounted(async () => {
  await router.isReady();
  clockTimer = window.setInterval(() => {
    currentTime.value = Date.now();
  }, 15_000);
  liveTimer = window.setInterval(refreshLiveWhenVisible, 60_000);
  document.addEventListener('visibilitychange', refreshLiveWhenVisible);
  void initialize();
});

onBeforeUnmount(() => {
  if (clockTimer !== null) {
    window.clearInterval(clockTimer);
  }

  if (liveTimer !== null) {
    window.clearInterval(liveTimer);
  }

  document.removeEventListener('visibilitychange', refreshLiveWhenVisible);
});
</script>

<template>
  <TooltipProvider :delay-duration="180" :skip-delay-duration="350" disable-hoverable-content>
    <header class="topbar">
      <div class="topbar-inner">
        <RouterLink
          class="brand"
          :to="{ path: '/dashboard', query: patchQuery(route.query, { view: null }) }"
          aria-label="Pagepulse dashboard"
        >
          <img class="brand-mark" src="/assets/pulse.svg" alt="" />
          <span class="brand-label">Pagepulse</span>
        </RouterLink>

        <div v-if="!isSitesPage && sites.length > 0" class="site-select-wrap">
          <SiteSelect :sites="sites" :model-value="activeSite?.id ?? null" @select="selectSite" />
        </div>

        <nav v-if="isDashboardPage && activeSite" class="period-tabs" aria-label="Report period">
          <RouterLink
            v-for="period in periods"
            :key="period.key"
            class="period-tab"
            :to="{
              path: '/dashboard',
              query: patchQuery(route.query, { period: period.key, from: null, to: null, back: null }),
            }"
            :aria-current="currentPeriod === period.key ? 'page' : undefined"
            :title="periodWords[period.key]"
          >
            {{ period.label }}
          </RouterLink>
          <CustomDates :data="data" :selected="currentPeriod === 'custom'" @apply="updateFilter" />
        </nav>

        <div class="topbar-actions">
          <span v-if="email" class="user-email" :title="email">{{ email }}</span>

          <span
            v-if="isDashboardPage && live !== null"
            class="online-status topbar-live-status"
            :data-zero="live === 0"
            :aria-label="`${numberFormatter.format(live)} visitors online in the last five minutes`"
            title="Visitors in the last five minutes"
            aria-live="polite"
          >
            <span class="online-dot" aria-hidden="true" />
            <span class="numeric">{{ numberFormatter.format(live) }}</span>
            <span>live</span>
          </span>

          <RouterLink
            class="nav-link"
            :to="{ path: '/dashboard', query: patchQuery(route.query, { view: null }) }"
            aria-label="Stats"
            :aria-current="isDashboardPage ? 'page' : undefined"
          >
            <span class="nav-link-label">Stats</span>
          </RouterLink>

          <RouterLink
            class="nav-link"
            :to="sitesLocation"
            aria-label="Sites"
            :aria-current="isSitesPage ? 'page' : undefined"
          >
            <span class="nav-link-label">Sites</span>
          </RouterLink>

          <a class="sign-out" href="/cdn-cgi/access/logout" aria-label="Sign out" title="Sign out">
            <LogOutIcon class="icon-16" aria-hidden="true" /> Sign out
          </a>
        </div>
      </div>
    </header>

    <main class="app-main">
      <div v-if="!ready" class="loading-state" role="status" aria-live="polite">
        <RefreshCwIcon class="loading-spinner icon-19" aria-hidden="true" />
        <span>Loading dashboard…</span>
      </div>

      <div v-else-if="shellError" class="error-panel" role="alert">
        <p>{{ shellError }}</p>
        <div><button class="btn" type="button" @click="retryLoad">Reload dashboard</button></div>
      </div>

      <template v-else-if="isDashboardPage">
        <template v-if="!data && loading">
          <div class="loading-state" role="status" aria-live="polite">
            <RefreshCwIcon class="loading-spinner icon-19" aria-hidden="true" />
            <span>Loading the numbers…</span>
          </div>
        </template>

        <div v-else-if="loadError" class="error-panel" role="alert">
          <p>{{ loadError }}</p>
          <div class="flex flex-wrap gap-2">
            <button class="btn" type="button" @click="retryLoad">Try again</button>
            <button v-if="reportFilters.length" class="btn" type="button" @click="clearAllFilters">
              Clear filters
            </button>
            <button
              v-if="currentPeriod === 'custom' || route.query.back"
              class="btn"
              type="button"
              @click="updateFilter({ period: '7d', from: null, to: null, back: null })"
            >
              Last 7 days
            </button>
          </div>
        </div>

        <div v-else-if="sites.length === 0" class="message-panel">
          <PanelsTopLeftIcon class="section-title-icon icon-22" aria-hidden="true" />
          <h1 class="message-title">Add your first site to start tracking</h1>
          <p class="message-copy">Register a domain, then add the analytics script to your site.</p>
          <div><RouterLink class="btn btn-primary" :to="sitesLocation">Manage sites</RouterLink></div>
        </div>

        <template v-else-if="data">
          <h1 class="sr-only">{{ activeSite?.title }} statistics</h1>
          <div class="report-meta" aria-label="Report details">
            <div class="date-tools">
              <div class="date-steps" :class="{ single: data.period === 'all' }">
                <button
                  type="button"
                  v-if="data.period !== 'all'"
                  aria-label="Previous period"
                  title="Previous period"
                  class="tool-button"
                  :disabled="loading || !prevStep"
                  @click="prevStep && updateFilter(prevStep)"
                >
                  <ChevronLeftIcon :size="16" />
                </button>
                <CustomDates
                  :data="data"
                  :label="reportRange"
                  :selected="currentPeriod === 'custom'"
                  @apply="updateFilter"
                />
                <button
                  type="button"
                  v-if="data.period !== 'all'"
                  aria-label="Next period"
                  title="Next period"
                  class="tool-button"
                  :disabled="loading || !nextStep"
                  @click="nextStep && updateFilter(nextStep)"
                >
                  <ChevronRightIcon :size="16" />
                </button>
              </div>
              <CopyReport />
            </div>
            <div class="report-actions">
              <PageFinder :key="'pages:' + data.site" :account="email" :data="data" @filter="updateFilter" />
              <SavedFilters
                :key="data.site"
                :site="data.site"
                :account="email"
                :describe="describeFilters"
                @apply="applyFilters"
              />
            </div>
            <div class="report-meta-status">
              <span
                v-if="live !== null"
                class="online-status report-live-status"
                :data-zero="live === 0"
                :aria-label="`${numberFormatter.format(live)} visitors online in the last five minutes`"
                title="Visitors in the last five minutes"
                aria-live="polite"
              >
                <span class="online-dot" aria-hidden="true" />
                <span class="numeric">{{ numberFormatter.format(live) }}</span>
                <span>live</span>
              </span>
              <button
                class="btn refresh-button"
                aria-label="Refresh"
                aria-describedby="report-age"
                type="button"
                title="Request the latest dashboard data. A recent cached response may be returned."
                @click="retryLoad"
              >
                <RefreshCwIcon class="icon-14" aria-hidden="true" />
                <span id="report-age"
                  ><span v-if="updatedAt" class="age-label">Updated </span>{{ updatedAt || 'Refresh' }}</span
                >
              </button>
            </div>
          </div>

          <div v-if="reportFilters.length > 0" class="filter-chips" aria-label="Active filters">
            <span v-for="filter in reportFilters" :key="filter.key" class="filter-chip">
              <span class="filter-chip-label">{{ filter.label }}</span>
              <button
                class="filter-chip-clear"
                type="button"
                :aria-label="`Clear ${filterLabels[filter.key].toLowerCase()} filter`"
                :title="`Clear ${filterLabels[filter.key].toLowerCase()} filter`"
                @click="clearFilter(filter)"
              >
                <XIcon class="icon-13" aria-hidden="true" />
              </button>
            </span>
            <button class="filter-reset" type="button" @click="clearAllFilters">
              <FunnelXIcon :size="14" aria-hidden="true" />Clear all
            </button>
          </div>

          <div v-if="loading" class="loading-inline" role="status" aria-live="polite">
            <RefreshCwIcon class="loading-spinner icon-14" aria-hidden="true" />
            <span>Updating report…</span>
          </div>

          <template v-if="noReportData">
            <div class="message-panel" role="status">
              <CalendarDaysIcon class="section-title-icon icon-21" aria-hidden="true" />
              <h2 class="message-title">No page views in this period</h2>
              <p class="message-copy">
                Choose another period or check that the analytics script is installed on your site.
              </p>
              <div><RouterLink class="btn" :to="sitesLocation">Review site setup</RouterLink></div>
            </div>
            <Projects
              v-if="data?.projects"
              class="mt-3"
              :data="data"
              :rows="data.projects"
              :inert="loading"
              @select="selectSite"
            />
            <MissingPages v-if="data" class="mt-3" :data="data" />
          </template>

          <RouterView v-else v-slot="{ Component }">
            <component
              :is="Component"
              v-if="Component && data"
              :key="data.site"
              :account="email"
              :data="data"
              :loading="loading"
              @filter="updateFilter"
              @select="selectSite"
            />
          </RouterView>
        </template>
      </template>

      <RouterView v-else-if="ready" v-slot="{ Component }">
        <component
          :is="Component"
          v-if="Component"
          :sites="sites"
          :on-changed="reloadSites"
          @added="addSite"
          @select="selectSite"
        />
      </RouterView>
    </main>
  </TooltipProvider>
</template>
