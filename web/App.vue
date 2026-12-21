<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import {
  Activity,
  BarChart3,
  Building2,
  CalendarDays,
  Globe2,
  LoaderCircle,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-vue-next';
import SiteSelect from './SiteSelect.vue';
import {
  breakdownRequestKey,
  buildBreakdownUrl,
  createRequestSequence,
  normalizedPeriod,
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

interface ApiErrorResponse {
  error?: string;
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
const filterLabels: Record<string, string> = {
  page: 'Page',
  channel: 'Channel',
  referrer: 'Source',
  device: 'Device',
  browser: 'Browser',
  os: 'OS',
};
const filterKeys = ['page', 'channel', 'referrer', 'device', 'browser', 'os'] as const;
const requestSequence = createRequestSequence();
const numberFormatter = new Intl.NumberFormat('en-US');

const sites = ref<Site[]>([]);
const email = ref<string | null>(null);
const data = ref<Breakdown | null>(null);
const ready = ref(false);
const loading = ref(false);
const loadError = ref<string | null>(null);
const shellError = ref<string | null>(null);

const isSitesPage = computed(() => route.path === '/dashboard/sites');
const isDashboardPage = computed(() => route.path === '/dashboard');
const currentPeriod = computed(() => normalizedPeriod(route.query));
const activeSite = computed(() => {
  const value = queryString(route.query, 'site');
  return sites.value.find((site) => site.id === value || site.domain === value) ?? null;
});
const reportFilters = computed(() => {
  const filters: { key: (typeof filterKeys)[number]; label: string }[] = [];

  for (const key of filterKeys) {
    const value = queryString(route.query, key);

    if (value) {
      const displayValue = key === 'channel' ? (channelNames[value] ?? value) : value;
      filters.push({ key, label: `${filterLabels[key]}: ${displayValue}` });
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
const reportRange = computed(() => {
  if (!data.value) {
    return '';
  }

  const offset = data.value.tz_offset ?? localTimezoneOffset();
  const from = dateAtOffset(data.value.range.from, offset);
  const to = dateAtOffset(data.value.range.to, offset);

  if (!from || !to) {
    return '';
  }

  const dateFormat = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return `${dateFormat.format(from)} – ${dateFormat.format(to)}`;
});
const updatedAt = computed(() => {
  if (!data.value) {
    return '';
  }

  const offset = data.value.tz_offset ?? localTimezoneOffset();
  const updated = dateAtOffset(data.value.range.to, offset);

  if (!updated) {
    return 'Update time unavailable';
  }

  const label = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(updated);

  return `Updated ${label}`;
});
const timezone = computed(() => timezoneLabel(data.value?.tz_offset ?? localTimezoneOffset()));

function localTimezoneOffset(): number {
  return -new Date().getTimezoneOffset();
}

function dateAtOffset(value: string, offset: number): Date | null {
  const timestamp = new Date(value).getTime();

  if (!Number.isFinite(timestamp)) {
    return null;
  }

  return new Date(timestamp + offset * 60_000);
}

function timezoneLabel(minutes: number): string {
  if (minutes === 0) {
    return 'UTC';
  }

  const sign = minutes > 0 ? '+' : '−';
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const rest = absolute % 60;

  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...init?.headers,
      },
    });
  } catch {
    throw new Error(
      'Could not load the data. Your Access session may have expired, or the network is down. Reload the page.',
    );
  }

  let body: unknown = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.status === 403) {
    throw new Error('Your Access session expired. Reload the page to sign in again.');
  }

  if (!response.ok) {
    const message = (body as ApiErrorResponse | null)?.error;
    throw new Error(message || `Something went wrong (error ${response.status}). Reload the page to try again.`);
  }

  return body as T;
}

function siteQueryIsCanonical(): boolean {
  const requestedSite = queryString(route.query, 'site');

  if (sites.value.length === 0) {
    if (!isSitesPage.value) {
      void router.replace({ path: '/dashboard/sites', query: patchQuery(route.query, { view: null }) });
    }

    return false;
  }

  const match = sites.value.find((site) => site.id === requestedSite || site.domain === requestedSite);
  const selected = match ?? sites.value[0];

  if (requestedSite !== selected.id) {
    void router.replace({ path: '/dashboard', query: patchQuery(route.query, { site: selected.id, view: null }) });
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
  }

  const request = requestSequence.begin();
  loading.value = true;
  loadError.value = null;

  try {
    const breakdown = await api<Breakdown>(buildBreakdownUrl(route.query, localTimezoneOffset()));

    if (!requestSequence.isCurrent(request)) {
      return;
    }

    data.value = breakdown;
    loading.value = false;
  } catch (error) {
    if (!requestSequence.isCurrent(request)) {
      return;
    }

    data.value = null;
    loading.value = false;
    loadError.value = error instanceof Error ? error.message : 'Could not load the dashboard data.';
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
  const query = patchQuery(route.query, patch);
  const metricOnly = Object.keys(patch).length === 1 && Object.hasOwn(patch, 'metric');
  const navigation = { path: route.path, query };

  if (metricOnly) {
    void router.replace(navigation);
    return;
  }

  void router.push(navigation);
}

function clearFilter(key: (typeof filterKeys)[number]) {
  updateFilter({ [key]: null });
}

function selectSite(siteId: string) {
  const query = patchQuery(route.query, {
    site: siteId,
    page: null,
    channel: null,
    referrer: null,
    device: null,
    browser: null,
    os: null,
    view: null,
  });

  void router.push({ path: '/dashboard', query });
}

function addSite(site: Site) {
  sites.value = [...sites.value.filter((current) => current.id !== site.id), site].sort((left, right) =>
    left.domain.localeCompare(right.domain),
  );
  void router.replace({ path: '/dashboard/sites', query: patchQuery(route.query, { site: site.id, view: null }) });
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
  void initialize();
});
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="topbar-inner">
        <RouterLink
          class="brand"
          :to="{
            path: '/dashboard',
            query: patchQuery(route.query, {
              page: null,
              channel: null,
              referrer: null,
              device: null,
              browser: null,
              os: null,
              view: null,
            }),
          }"
          aria-label="Pagepulse dashboard"
        >
          <span class="brand-mark"><BarChart3 :size="17" aria-hidden="true" /></span>
          <span>Pagepulse</span>
        </RouterLink>

        <div v-if="!isSitesPage && sites.length > 0" class="site-select-wrap">
          <SiteSelect :sites="sites" :model-value="activeSite?.id ?? null" @select="selectSite" />
        </div>

        <nav v-if="isDashboardPage && activeSite" class="period-tabs" aria-label="Report period">
          <RouterLink
            v-for="period in periods"
            :key="period.key"
            class="period-tab"
            :to="{ path: '/dashboard', query: patchQuery(route.query, { period: period.key }) }"
            :aria-current="currentPeriod === period.key ? 'page' : undefined"
            :title="periodWords[period.key]"
          >
            {{ period.label }}
          </RouterLink>
        </nav>

        <div class="topbar-actions">
          <span
            v-if="isDashboardPage && data"
            class="online-status"
            :data-zero="data.summary.live_visitors === 0"
            :aria-label="`${numberFormatter.format(data.summary.live_visitors)} visitors online in the last five minutes`"
            title="Visitors in the last five minutes"
            aria-live="polite"
          >
            <Activity :size="15" aria-hidden="true" />
            <span class="numeric">{{ numberFormatter.format(data.summary.live_visitors) }}</span>
            <span>online</span>
            <span class="online-dot" aria-hidden="true" />
          </span>

          <span v-if="email" class="user-email" :title="email">{{ email }}</span>

          <RouterLink
            class="nav-link"
            :to="{ path: '/dashboard', query: patchQuery(route.query, { view: null }) }"
            aria-label="Stats"
            :aria-current="isDashboardPage ? 'page' : undefined"
          >
            <BarChart3 class="nav-link-icon" :size="16" aria-hidden="true" />
            <span class="nav-link-label">Stats</span>
          </RouterLink>

          <RouterLink
            class="nav-link"
            :to="{
              path: '/dashboard/sites',
              query: patchQuery(route.query, {
                page: null,
                channel: null,
                referrer: null,
                device: null,
                browser: null,
                os: null,
                view: null,
              }),
            }"
            aria-label="Sites"
            :aria-current="isSitesPage ? 'page' : undefined"
          >
            <Globe2 class="nav-link-icon" :size="16" aria-hidden="true" />
            <span class="nav-link-label">Sites</span>
          </RouterLink>

          <a class="sign-out" href="/cdn-cgi/access/logout" aria-label="Sign out">
            <LogOut :size="16" aria-hidden="true" />
            <span class="sign-out-label">Sign out</span>
          </a>
        </div>
      </div>
    </header>

    <main class="app-main">
      <div v-if="!ready" class="loading-state" role="status" aria-live="polite">
        <LoaderCircle class="loading-spinner" :size="19" aria-hidden="true" />
        <span>Loading dashboard…</span>
      </div>

      <div v-else-if="shellError" class="error-panel" role="alert">
        <p>{{ shellError }}</p>
        <div><button class="btn" type="button" @click="retryLoad">Reload dashboard</button></div>
      </div>

      <template v-else-if="isDashboardPage">
        <template v-if="!data && loading">
          <div class="loading-state" role="status" aria-live="polite">
            <LoaderCircle class="loading-spinner" :size="19" aria-hidden="true" />
            <span>Loading the numbers…</span>
          </div>
        </template>

        <div v-else-if="loadError" class="error-panel" role="alert">
          <p>{{ loadError }}</p>
          <div><button class="btn" type="button" @click="retryLoad">Try again</button></div>
        </div>

        <div v-else-if="sites.length === 0" class="message-panel">
          <Building2 :size="22" class="section-title-icon" aria-hidden="true" />
          <h1 class="message-title">Add your first site to start tracking</h1>
          <p class="message-copy">Register a domain, then add the analytics script to your site.</p>
          <div><RouterLink class="btn btn-primary" to="/dashboard/sites">Manage sites</RouterLink></div>
        </div>

        <template v-else-if="data">
          <div class="main-heading">
            <div class="main-heading-copy">
              <h1 class="page-title">{{ activeSite?.name || activeSite?.domain || 'Pagepulse' }}</h1>
              <p v-if="activeSite?.name && activeSite.name !== activeSite.domain" class="page-subtitle">
                {{ activeSite.domain }}
              </p>
              <div class="report-meta" aria-label="Report details">
                <span class="report-meta-item"
                  ><CalendarDays :size="14" aria-hidden="true" />{{ periodWords[currentPeriod] }}</span
                >
                <span v-if="reportRange" class="report-meta-item">{{ reportRange }}</span>
                <span class="report-meta-item" :title="`Report times use ${timezone}`">{{ timezone }}</span>
                <span v-if="updatedAt" class="report-meta-item">{{ updatedAt }}</span>
              </div>
            </div>
            <button
              class="btn"
              type="button"
              title="Request the latest dashboard data. A recent cached response may be returned."
              @click="retryLoad"
            >
              <RefreshCw :size="14" aria-hidden="true" />
              Refresh
            </button>
          </div>

          <div v-if="reportFilters.length > 0" class="filter-chips" aria-label="Active filters">
            <span v-for="filter in reportFilters" :key="filter.key" class="filter-chip">
              <span class="filter-chip-label">{{ filter.label }}</span>
              <button
                class="filter-chip-clear"
                type="button"
                :aria-label="`Clear ${filterLabels[filter.key].toLowerCase()} filter`"
                :title="`Clear ${filterLabels[filter.key].toLowerCase()} filter`"
                @click="clearFilter(filter.key)"
              >
                <X :size="13" aria-hidden="true" />
              </button>
            </span>
          </div>

          <div v-if="loading" class="loading-inline" role="status" aria-live="polite">
            <LoaderCircle class="loading-spinner" :size="14" aria-hidden="true" />
            <span>Updating report…</span>
          </div>

          <div v-if="noReportData" class="message-panel" role="status">
            <CalendarDays :size="21" class="section-title-icon" aria-hidden="true" />
            <h2 class="message-title">No page views in this period</h2>
            <p class="message-copy">
              Choose another period or check that the analytics script is installed on your site.
            </p>
            <div><RouterLink class="btn" to="/dashboard/sites">Review site setup</RouterLink></div>
          </div>

          <RouterView v-else v-slot="{ Component }">
            <component
              :is="Component"
              v-if="Component && data"
              :data="data"
              :loading="loading"
              @filter="updateFilter"
            />
          </RouterView>
        </template>
      </template>

      <RouterView v-else-if="ready" v-slot="{ Component }">
        <component :is="Component" v-if="Component" :sites="sites" @added="addSite" @select="selectSite" />
      </RouterView>
    </main>
  </div>
</template>
