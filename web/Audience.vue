<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, type Component } from 'vue';
import { useRoute } from 'vue-router';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { FeatureCollection } from 'geojson';
import isoCountries from 'i18n-iso-countries';
import englishLocale from 'i18n-iso-countries/langs/en.json';
import {
  Apple,
  Chrome,
  Compass,
  Cpu,
  Flame,
  Globe,
  Laptop,
  MapPin,
  Monitor,
  PanelsTopLeft,
  Smartphone,
  Tablet,
  Terminal,
  Users,
  ChevronDown,
  ChevronUp,
} from 'lucide-vue-next';
import type { Breakdown } from '../src/types';

const props = defineProps<{ data: Breakdown }>();
const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

type FilterKey = 'device' | 'browser' | 'os';
type GroupKey = 'devices' | 'browsers' | 'operating_systems';

interface AudienceItem {
  name: string;
  views: number;
  timed_views?: number;
  avg_engaged_seconds?: number | null;
}

interface AudienceGroup {
  key: GroupKey;
  filter: FilterKey;
  title: string;
  description: string;
  icon: Component;
  items: AudienceItem[];
}

interface DonutSegment {
  name: string;
  color: string;
  dasharray: string;
  dashoffset: string;
}

interface DonutGroup extends AudienceGroup {
  total: number;
  segments: DonutSegment[];
}

interface MapShape {
  key: string;
  code: string | null;
  name: string;
  views: number;
  path: string;
}

type CountryFeature = FeatureCollection['features'][number];

isoCountries.registerLocale(englishLocale);

const route = useRoute();
const numberFormatter = new Intl.NumberFormat();
const palette = [
  '#2563eb',
  '#60a5fa',
  '#93c5fd',
  '#38bdf8',
  '#818cf8',
  '#a78bfa',
  '#34d399',
  '#fbbf24',
  '#f97316',
  '#94a3b8',
  '#c084fc',
];
const choroplethPalette = ['#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#2563eb'];
const ringRadius = 42;
const ringCircumference = 2 * Math.PI * ringRadius;
const mapFeatures = ref<FeatureCollection | null>(null);
const mapPathGenerator = shallowRef<((country: CountryFeature) => string | null) | null>(null);
const mapLoadFailed = ref(false);
const showAllCountries = ref(false);
const showAllCities = ref(false);

const flagAssets = import.meta.glob<string>('../node_modules/country-flag-emoji-json/dist/images/*.svg', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

onMounted(async () => {
  try {
    const [{ default: world }, { feature }, { geoEqualEarth, geoPath }] = await Promise.all([
      import('world-atlas/countries-110m.json'),
      import('topojson-client'),
      import('d3-geo'),
    ]);
    const worldTopology = world as unknown as Topology;
    const features = feature(worldTopology, worldTopology.objects.countries as GeometryCollection) as FeatureCollection;

    mapPathGenerator.value = geoPath(geoEqualEarth().fitSize([860, 360], features));
    mapFeatures.value = features;
  } catch {
    mapLoadFailed.value = true;
  }
});

const groups = computed<AudienceGroup[]>(() => [
  {
    key: 'devices',
    filter: 'device',
    title: 'Devices',
    description: 'Device mix and average time',
    icon: Monitor,
    items: props.data.devices.map((item) => ({
      name: item.name,
      views: item.views,
      timed_views: item.timed_views,
      avg_engaged_seconds: item.avg_engaged_seconds,
    })),
  },
  {
    key: 'browsers',
    filter: 'browser',
    title: 'Browsers',
    description: 'Views by browser',
    icon: Globe,
    items: props.data.browsers.map((item) => ({
      name: item.name,
      views: item.views,
    })),
  },
  {
    key: 'operating_systems',
    filter: 'os',
    title: 'Operating systems',
    description: 'Views by platform',
    icon: Cpu,
    items: props.data.operating_systems.map((item) => ({
      name: item.name,
      views: item.views,
    })),
  },
]);

const donutGroups = computed<DonutGroup[]>(() =>
  groups.value.map((group) => {
    const items = [...group.items].sort((a, b) => b.views - a.views);
    const total = items.reduce((sum, item) => sum + Math.max(0, item.views), 0);
    let offset = 0;

    const segments =
      total > 0
        ? items.map((item, index) => {
            const arc = (Math.max(0, item.views) / total) * ringCircumference;
            const segment: DonutSegment = {
              name: item.name,
              color: palette[index % palette.length] ?? '#2563eb',
              dasharray: `${Math.max(0, arc - 1.5)} ${ringCircumference}`,
              dashoffset: `${-offset}`,
            };
            offset += arc;

            return segment;
          })
        : [];

    return { ...group, items, total, segments };
  }),
);

const countriesByViews = computed(() => [...props.data.countries].sort((a, b) => b.views - a.views));

const citiesByViews = computed(() => [...props.data.cities].sort((a, b) => b.views - a.views));

const rankedCountries = computed(() =>
  showAllCountries.value ? countriesByViews.value : countriesByViews.value.slice(0, 6),
);

const rankedCities = computed(() => (showAllCities.value ? citiesByViews.value : citiesByViews.value.slice(0, 6)));

const maxCountryViews = computed(() => rankedCountries.value[0]?.views ?? 0);
const maxCityViews = computed(() => rankedCities.value[0]?.views ?? 0);

const mapShapes = computed<MapShape[]>(() => {
  if (!mapFeatures.value || !mapPathGenerator.value) {
    return [];
  }

  const viewsByNumericCode = new Map<string, number>();

  for (const country of props.data.countries) {
    const numericCode = isoCountries.alpha2ToNumeric(country.code.toUpperCase());

    if (numericCode) {
      viewsByNumericCode.set(numericCode.padStart(3, '0'), country.views);
    }
  }

  return mapFeatures.value.features.flatMap((country) => {
    const numericCode = String(country.id ?? '').padStart(3, '0');
    const code = isoCountries.numericToAlpha2(numericCode) ?? null;
    const countryPath = mapPathGenerator.value?.(country) ?? null;

    if (!countryPath) {
      return [];
    }

    return [
      {
        key: numericCode,
        code,
        name: code ? countryName(code) : 'Unmapped country',
        views: viewsByNumericCode.get(numericCode) ?? 0,
        path: countryPath,
      },
    ];
  });
});

const mapMaximum = computed(() => mapShapes.value.reduce((maximum, shape) => Math.max(maximum, shape.views), 0));

const countryTotalViews = computed(() =>
  props.data.countries.reduce((total, item) => total + Math.max(0, item.views), 0),
);

function countryName(code: string): string {
  const normalizedCode = code.trim().toUpperCase();

  if (normalizedCode.length === 2) {
    return isoCountries.getName(normalizedCode, 'en') ?? normalizedCode;
  }

  return code;
}

function flagSource(code: string): string | undefined {
  const normalizedCode = code.trim().toUpperCase();

  if (normalizedCode.length !== 2) {
    return undefined;
  }

  return flagAssets[`../node_modules/country-flag-emoji-json/dist/images/${normalizedCode}.svg`];
}

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function formatPercent(value: number, total: number): string {
  if (total <= 0) {
    return '0%';
  }

  const percentage = Math.round((Math.max(0, value) / total) * 100);

  if (value > 0 && percentage === 0) {
    return '<1%';
  }

  return `${percentage}%`;
}

function formatEngagedTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) {
    return 'No time data';
  }

  const roundedSeconds = Math.max(0, Math.round(seconds));

  if (roundedSeconds < 60) {
    return `${roundedSeconds}s`;
  }

  const minutes = Math.floor(roundedSeconds / 60);
  const remainingSeconds = roundedSeconds % 60;

  return remainingSeconds > 0 ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`;
}

function rowWidth(views: number, maximum: number): string {
  if (maximum <= 0 || views <= 0) {
    return '0%';
  }

  return `${Math.max(6, Math.round((views / maximum) * 100))}%`;
}

function countryFill(views: number): string {
  if (views <= 0 || mapMaximum.value <= 0) {
    return '#dce4ef';
  }

  const intensity = Math.sqrt(views / mapMaximum.value);
  const paletteIndex = Math.min(
    choroplethPalette.length - 1,
    Math.max(0, Math.ceil(intensity * choroplethPalette.length) - 1),
  );

  return choroplethPalette[paletteIndex] ?? '#2563eb';
}

function categoryIcon(key: GroupKey, name: string): Component {
  const normalizedName = name.toLowerCase();

  if (key === 'devices') {
    if (normalizedName.includes('mobile') || normalizedName.includes('phone')) {
      return Smartphone;
    }

    if (normalizedName.includes('tablet')) {
      return Tablet;
    }

    if (normalizedName.includes('desktop')) {
      return Monitor;
    }

    return Laptop;
  }

  if (key === 'operating_systems' && normalizedName.includes('android')) {
    return Smartphone;
  }

  if (key === 'operating_systems' && normalizedName.includes('ios')) {
    return Tablet;
  }

  if (key === 'operating_systems' && normalizedName.includes('windows')) {
    return PanelsTopLeft;
  }

  if (key === 'operating_systems' && normalizedName.includes('mac')) {
    return Apple;
  }

  if (key === 'operating_systems' && normalizedName.includes('linux')) {
    return Terminal;
  }

  if (key === 'browsers' && normalizedName.includes('chrome')) {
    return Chrome;
  }

  if (key === 'browsers' && normalizedName.includes('safari')) {
    return Compass;
  }

  if (key === 'browsers' && normalizedName.includes('firefox')) {
    return Flame;
  }

  if (key === 'browsers' && normalizedName.includes('edge')) {
    return PanelsTopLeft;
  }

  return key === 'browsers' ? Globe : Cpu;
}

function categoryLabel(key: GroupKey, name: string): string {
  if (key !== 'devices') {
    return name;
  }

  const normalizedName = name.toLowerCase();

  if (normalizedName === 'desktop') {
    return 'Desktop';
  }

  if (normalizedName === 'mobile') {
    return 'Mobile';
  }

  if (normalizedName === 'tablet') {
    return 'Tablet';
  }

  return name;
}

function selectedFilter(key: FilterKey, value: string): boolean {
  const selected = route.query[key];
  return typeof selected === 'string' && selected === value;
}

function toggleFilter(key: FilterKey, value: string): void {
  emit('filter', {
    [key]: selectedFilter(key, value) ? null : value,
  });
}
</script>

<template>
  <section class="panel audience-panel" aria-labelledby="audience-heading">
    <header class="audience-heading-row">
      <div>
        <h2 id="audience-heading" class="section-title">
          <Users :size="18" :stroke-width="1.8" aria-hidden="true" />
          Audience
        </h2>
        <p class="muted audience-subtitle">Where visitors come from and how they browse</p>
      </div>
      <span class="audience-total">{{ formatNumber(countryTotalViews) }} page views</span>
    </header>

    <div class="audience-geography">
      <figure class="audience-map" aria-labelledby="audience-map-title">
        <div class="audience-subheading">
          <div>
            <h3 id="audience-map-title">Page views by country</h3>
            <p class="muted">A complete view of reported locations</p>
          </div>
          <div class="map-legend" aria-label="Map colour scale from fewer to more views">
            <span>Fewer</span>
            <span
              v-for="color in choroplethPalette"
              :key="color"
              class="map-legend-step"
              :style="{ backgroundColor: color }"
            />
            <span>More</span>
          </div>
        </div>

        <div class="map-frame">
          <svg
            v-if="mapFeatures"
            class="world-map"
            viewBox="0 0 860 360"
            role="img"
            aria-label="World map of page views by country"
            preserveAspectRatio="xMidYMid meet"
          >
            <path
              v-for="shape in mapShapes"
              :key="shape.key"
              :d="shape.path"
              :fill="countryFill(shape.views)"
              class="map-country"
            >
              <title>{{ shape.name }} · {{ formatNumber(shape.views) }} views</title>
            </path>
          </svg>
          <div v-else class="map-loading" role="status">
            <span>{{ mapLoadFailed ? 'Map unavailable' : 'Loading map…' }}</span>
          </div>
        </div>

        <figcaption class="map-attribution">
          Map data:
          <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>
          via world-atlas. Flags:
          <a href="https://openmoji.org/" target="_blank" rel="noreferrer">OpenMoji</a>
          (CC BY-SA 4.0), bundled locally.
        </figcaption>
      </figure>

      <div class="audience-rankings">
        <section class="ranking-list" aria-labelledby="country-ranking-title">
          <div class="ranking-heading">
            <h3 id="country-ranking-title">Top countries</h3>
            <span class="muted">by page views</span>
          </div>

          <ol
            v-if="rankedCountries.length"
            id="country-ranking-list"
            class="rank-rows"
            :class="{ 'is-expanded': showAllCountries }"
          >
            <li v-for="(country, index) in rankedCountries" :key="country.code" class="rank-row">
              <div class="rank-row-main">
                <span class="rank-index">{{ String(index + 1).padStart(2, '0') }}</span>
                <img
                  v-if="flagSource(country.code)"
                  :src="flagSource(country.code)"
                  :alt="`${countryName(country.code)} flag`"
                  class="country-flag"
                  width="22"
                  height="16"
                  loading="lazy"
                  decoding="async"
                />
                <span v-else class="country-flag country-flag-fallback" aria-hidden="true">•</span>
                <span class="rank-name">{{ countryName(country.code) }}</span>
                <span class="rank-count">
                  {{ formatNumber(country.views) }} · {{ formatPercent(country.views, data.summary.views) }}
                </span>
              </div>
              <span class="rank-track" aria-hidden="true">
                <span class="rank-fill" :style="{ width: rowWidth(country.views, maxCountryViews) }" />
              </span>
            </li>
          </ol>
          <p v-else class="ranking-empty">No country data for this period.</p>
          <button
            v-if="countriesByViews.length > 6"
            type="button"
            class="audience-expand-button"
            aria-controls="country-ranking-list"
            :aria-expanded="showAllCountries"
            @click="showAllCountries = !showAllCountries"
          >
            <component :is="showAllCountries ? ChevronUp : ChevronDown" :size="14" aria-hidden="true" />
            {{ showAllCountries ? 'Show top 6' : `Show all ${countriesByViews.length} countries` }}
          </button>
        </section>

        <section class="ranking-list" aria-labelledby="city-ranking-title">
          <div class="ranking-heading">
            <h3 id="city-ranking-title">Top cities</h3>
            <span class="muted">by page views</span>
          </div>

          <ol
            v-if="rankedCities.length"
            id="city-ranking-list"
            class="rank-rows"
            :class="{ 'is-expanded': showAllCities }"
          >
            <li v-for="(city, index) in rankedCities" :key="`${city.city}-${city.country}`" class="rank-row">
              <div class="rank-row-main">
                <span class="rank-index">{{ String(index + 1).padStart(2, '0') }}</span>
                <img
                  v-if="flagSource(city.country)"
                  :src="flagSource(city.country)"
                  :alt="`${countryName(city.country)} flag`"
                  class="country-flag"
                  width="22"
                  height="16"
                  loading="lazy"
                  decoding="async"
                />
                <span v-else class="country-flag country-flag-fallback" aria-hidden="true"><MapPin :size="12" /></span>
                <span class="rank-city-copy">
                  <span class="rank-name">{{ city.city }}</span>
                  <span class="rank-country">{{ countryName(city.country) }}</span>
                </span>
                <span class="rank-count">
                  {{ formatNumber(city.views) }} · {{ formatPercent(city.views, data.summary.views) }}
                </span>
              </div>
              <span class="rank-track" aria-hidden="true">
                <span class="rank-fill" :style="{ width: rowWidth(city.views, maxCityViews) }" />
              </span>
            </li>
          </ol>
          <p v-else class="ranking-empty">No city data for this period.</p>
          <button
            v-if="citiesByViews.length > 6"
            type="button"
            class="audience-expand-button"
            aria-controls="city-ranking-list"
            :aria-expanded="showAllCities"
            @click="showAllCities = !showAllCities"
          >
            <component :is="showAllCities ? ChevronUp : ChevronDown" :size="14" aria-hidden="true" />
            {{ showAllCities ? 'Show top 6' : `Show all ${citiesByViews.length} cities` }}
          </button>
        </section>
      </div>
    </div>

    <div class="audience-breakdown-heading">
      <div>
        <h3>Devices and software</h3>
        <p class="muted">Select a category to filter the report</p>
      </div>
      <span class="muted">{{ formatNumber(donutGroups[0]?.total ?? 0) }} device page views</span>
    </div>

    <div class="audience-breakdown-grid">
      <section
        v-for="group in donutGroups"
        :key="group.key"
        class="audience-breakdown-card"
        :aria-labelledby="`${group.key}-heading`"
      >
        <div class="breakdown-card-heading">
          <component :is="group.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <div>
            <h4 :id="`${group.key}-heading`">{{ group.title }}</h4>
            <p class="muted">{{ group.description }}</p>
          </div>
        </div>

        <div class="breakdown-chart-layout">
          <div class="donut-visual">
            <svg
              class="donut-chart"
              viewBox="0 0 112 112"
              role="img"
              :aria-label="`${group.title} distribution, ${formatNumber(group.total)} views`"
            >
              <circle class="donut-track" cx="56" cy="56" :r="ringRadius" />
              <circle
                v-for="segment in group.segments"
                :key="segment.name"
                class="donut-segment"
                cx="56"
                cy="56"
                :r="ringRadius"
                :stroke="segment.color"
                :stroke-dasharray="segment.dasharray"
                :stroke-dashoffset="segment.dashoffset"
                transform="rotate(-90 56 56)"
              >
                <title>{{ segment.name }}</title>
              </circle>
            </svg>
            <div class="donut-center" aria-hidden="true">
              <strong>{{ formatNumber(group.total) }}</strong>
              <span>views</span>
            </div>
          </div>

          <div v-if="group.items.length" class="breakdown-legend" role="group" :aria-label="`${group.title} filters`">
            <button
              v-for="(item, index) in group.items"
              :key="item.name"
              type="button"
              class="legend-filter"
              :class="{
                'is-selected': selectedFilter(group.filter, item.name),
                'is-muted': route.query[group.filter] && !selectedFilter(group.filter, item.name),
              }"
              :aria-pressed="selectedFilter(group.filter, item.name)"
              :aria-label="`${item.name}, ${formatNumber(item.views)} views${group.key === 'devices' ? `, average time ${formatEngagedTime(item.avg_engaged_seconds)}` : ''}`"
              @click="toggleFilter(group.filter, item.name)"
            >
              <component
                :is="categoryIcon(group.key, item.name)"
                :size="14"
                :stroke-width="1.8"
                class="legend-icon"
                aria-hidden="true"
              />
              <span class="legend-name">{{ categoryLabel(group.key, item.name) }}</span>
              <span class="legend-metric">
                <span class="legend-count">
                  {{ formatNumber(item.views) }} · {{ formatPercent(item.views, data.summary.views) }}
                </span>
                <span v-if="group.key === 'devices'" class="legend-average">
                  avg {{ formatEngagedTime(item.avg_engaged_seconds) }}
                </span>
              </span>
              <span
                class="legend-swatch"
                :style="{ backgroundColor: palette[index % palette.length] }"
                aria-hidden="true"
              />
            </button>
          </div>
          <p v-else class="breakdown-empty">No {{ group.title.toLowerCase() }} data for this period.</p>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.audience-panel {
  min-width: 0;
  display: grid;
  gap: 20px;
  border-radius: 12px;
  padding: 18px;
  color: #172033;
  background: #fff;
}

.audience-heading-row,
.audience-subheading,
.ranking-heading,
.audience-breakdown-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.audience-heading-row {
  align-items: flex-start;
}

.audience-heading-row .section-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #172033;
  font-size: 16px;
  font-weight: 650;
}

.audience-heading-row .section-title :deep(svg) {
  color: #2563eb;
}

.audience-subtitle,
.audience-subheading p,
.ranking-heading .muted,
.audience-breakdown-heading .muted,
.breakdown-card-heading .muted {
  margin-top: 3px;
  color: #64748b;
  font-size: 12px;
}

.audience-total {
  flex-shrink: 0;
  color: #64748b;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.audience-geography {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.audience-map {
  min-width: 0;
}

.audience-subheading {
  align-items: flex-start;
  margin-bottom: 8px;
}

.audience-subheading h3,
.ranking-heading h3,
.audience-breakdown-heading h3 {
  color: #172033;
  font-size: 13px;
  font-weight: 650;
}

.map-legend {
  display: flex;
  align-items: center;
  gap: 4px;
  color: #64748b;
  font-size: 12px;
  white-space: nowrap;
}

.map-legend-step {
  width: 10px;
  height: 8px;
  border-radius: 2px;
}

.map-frame {
  width: 100%;
  overflow: hidden;
  border: 1px solid #e7edf5;
  border-radius: 9px;
  background: #f8fafc;
}

.map-loading {
  display: grid;
  min-height: 220px;
  place-items: center;
  color: #94a3b8;
  font-size: 11px;
}

.world-map {
  display: block;
  width: 100%;
  height: auto;
  min-height: 210px;
  max-height: 290px;
}

.map-country {
  stroke: #fff;
  stroke-width: 0.75px;
  stroke-linejoin: round;
}

.map-attribution {
  margin-top: 7px;
  color: #94a3b8;
  font-size: 10px;
  line-height: 1.45;
}

.map-attribution a {
  color: #64748b;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.audience-rankings {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  min-width: 0;
}

.ranking-list {
  min-width: 0;
}

.ranking-heading {
  margin: 2px 0 9px;
}

.ranking-rows,
.rank-rows {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rank-rows.is-expanded {
  max-height: 320px;
  overflow-y: auto;
  padding-right: 4px;
  scrollbar-color: #cbd5e1 transparent;
  scrollbar-width: thin;
}

.rank-row {
  min-width: 0;
}

.rank-row-main {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  min-height: 26px;
}

.rank-index {
  width: 17px;
  flex: 0 0 17px;
  color: #94a3b8;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.country-flag {
  width: 22px;
  height: 16px;
  flex: 0 0 22px;
  object-fit: cover;
  border: 1px solid #e2e8f0;
  border-radius: 2px;
}

.country-flag-fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #94a3b8;
  background: #f1f5f9;
  font-size: 12px;
}

.rank-name,
.rank-count {
  overflow: hidden;
  color: #334155;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rank-name {
  flex: 1 1 auto;
  min-width: 0;
}

.rank-count {
  flex: 0 0 auto;
  color: #475569;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.rank-city-copy {
  display: grid;
  min-width: 0;
  flex: 1 1 auto;
  line-height: 1.2;
}

.rank-country {
  overflow: hidden;
  margin-top: 2px;
  color: #94a3b8;
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audience-expand-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  padding: 3px 0;
  color: #2563eb;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
}

.audience-expand-button:hover {
  color: #1d4ed8;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.audience-expand-button:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
  border-radius: 3px;
}

.rank-track {
  display: block;
  height: 3px;
  margin: 5px 0 0 24px;
  overflow: hidden;
  border-radius: 999px;
  background: #eff4fa;
}

.rank-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #93c5fd;
}

.ranking-empty,
.breakdown-empty {
  padding: 22px 8px;
  color: #94a3b8;
  font-size: 12px;
  text-align: center;
}

.audience-breakdown-heading {
  padding-top: 16px;
  border-top: 1px solid #e8edf4;
}

.audience-breakdown-heading .muted {
  margin-top: 3px;
}

.audience-breakdown-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.audience-breakdown-card {
  min-width: 0;
  padding: 12px;
  border: 1px solid #e7edf5;
  border-radius: 9px;
  background: #fbfcfe;
}

.breakdown-card-heading {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: #2563eb;
}

.breakdown-card-heading h4 {
  color: #172033;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.25;
}

.breakdown-card-heading .muted {
  margin-top: 2px;
  line-height: 1.3;
}

.breakdown-chart-layout {
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  margin-top: 10px;
}

.donut-visual {
  position: relative;
  width: 104px;
  height: 104px;
}

.donut-chart {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.donut-track,
.donut-segment {
  fill: none;
  stroke-width: 16px;
}

.donut-track {
  stroke: #e9eff7;
}

.donut-segment {
  stroke-linecap: butt;
}

.donut-center {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  color: #172033;
  pointer-events: none;
}

.donut-center strong {
  max-width: 76px;
  overflow: hidden;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
}

.donut-center span {
  margin-top: 1px;
  color: #94a3b8;
  font-size: 12px;
}

.breakdown-legend {
  display: grid;
  gap: 1px;
  max-height: 150px;
  overflow-y: auto;
  padding: 1px 2px 1px 0;
  scrollbar-color: #cbd5e1 transparent;
  scrollbar-width: thin;
}

.legend-filter {
  display: grid;
  grid-template-columns: 15px minmax(0, 1fr) auto 7px;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-height: 36px;
  padding: 3px 5px;
  border: 1px solid transparent;
  border-radius: 6px;
  color: #475569;
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    opacity 120ms ease;
}

.legend-filter:hover {
  border-color: #dbeafe;
  background: #eff6ff;
}

.legend-filter:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 1px;
}

.legend-filter.is-selected {
  border-color: #bfdbfe;
  color: #1d4ed8;
  background: #eff6ff;
}

.legend-filter.is-muted {
  opacity: 0.48;
}

.legend-icon {
  color: #64748b;
}

.legend-filter.is-selected .legend-icon {
  color: #2563eb;
}

.legend-name {
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.legend-metric {
  display: grid;
  justify-items: end;
  min-width: 0;
  line-height: 1.2;
}

.legend-count {
  color: #334155;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.legend-average {
  margin-top: 1px;
  color: #94a3b8;
  font-size: 12px;
  white-space: nowrap;
}

.legend-swatch {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

@media (max-width: 1100px) {
  .audience-geography {
    grid-template-columns: minmax(0, 1fr);
  }

  .audience-rankings {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .audience-breakdown-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .audience-panel {
    gap: 16px;
    padding: 14px;
  }

  .audience-rankings,
  .audience-breakdown-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .audience-rankings {
    gap: 14px;
  }

  .audience-breakdown-heading {
    align-items: flex-start;
  }
}

@media (max-width: 420px) {
  .audience-heading-row {
    gap: 8px;
  }

  .audience-total {
    max-width: 96px;
    text-align: right;
  }

  .audience-subheading {
    display: grid;
    gap: 8px;
  }

  .map-legend {
    justify-self: start;
  }

  .breakdown-chart-layout {
    grid-template-columns: 90px minmax(0, 1fr);
    gap: 8px;
  }

  .donut-visual {
    width: 90px;
    height: 90px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .legend-filter {
    transition: none;
  }
}
</style>
