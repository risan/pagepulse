<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, type Component } from 'vue';
import { useRoute } from 'vue-router';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { FeatureCollection } from 'geojson';
import isoCountries from 'i18n-iso-countries';
import englishLocale from 'i18n-iso-countries/langs/en.json';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
  faAndroid,
  faApple,
  faChrome,
  faEdge,
  faFirefoxBrowser,
  faLinux,
  faOpera,
  faSafari,
  faWindows,
} from '@fortawesome/free-brands-svg-icons';
import {
  ComputerDesktopIcon,
  CpuChipIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  GlobeAltIcon,
  MapPinIcon,
  UsersIcon,
  WindowIcon,
} from '@heroicons/vue/24/outline';
import AudienceRows, { type AudienceRow } from './components/AudienceRows.vue';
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
  icon: Component;
  items: AudienceItem[];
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
const numberFormatter = new Intl.NumberFormat('en-US');
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const choroplethPalette = ['#e8f2f0', '#c4dfdb', '#91c4bd', '#5ca69b', 'var(--blue)'];
const mapFeatures = ref<FeatureCollection | null>(null);
const mapPathGenerator = shallowRef<((country: CountryFeature) => string | null) | null>(null);
const mapLoadFailed = ref(false);
const mapTooltipShape = ref<MapShape | null>(null);
const mapTooltipPosition = ref({ left: 8, top: 8 });
const mapTooltipSource = ref<'pointer' | 'keyboard' | 'tap' | null>(null);

const flagAssets = import.meta.glob<string>('../node_modules/country-flag-emoji-json/dist/images/*.svg', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

onMounted(async () => {
  try {
    const [{ default: world }, { feature }, { geoNaturalEarth1, geoPath }] = await Promise.all([
      import('world-atlas/countries-110m.json'),
      import('topojson-client'),
      import('d3-geo'),
    ]);
    const worldTopology = world as unknown as Topology;
    const worldFeatures = feature(
      worldTopology,
      worldTopology.objects.countries as GeometryCollection,
    ) as FeatureCollection;
    const mapCountries = worldFeatures.features.filter(
      (country) => String(country.id ?? '').padStart(3, '0') !== '010',
    );
    const visibleWorld: FeatureCollection = { ...worldFeatures, features: mapCountries };

    mapPathGenerator.value = geoPath(
      geoNaturalEarth1().fitExtent(
        [
          [10, 10],
          [850, 350],
        ],
        visibleWorld,
      ),
    );
    mapFeatures.value = visibleWorld;
  } catch {
    mapLoadFailed.value = true;
  }
});

const filters = computed<Record<string, string | null>>(() =>
  Object.fromEntries(
    Object.entries(route.query).map(([key, value]) => [key, typeof value === 'string' ? value : null]),
  ),
);

const groups = computed<AudienceGroup[]>(() => [
  {
    key: 'devices',
    filter: 'device',
    title: 'Devices',
    icon: ComputerDesktopIcon,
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
    icon: GlobeAltIcon,
    items: props.data.browsers.map((item) => ({
      name: item.name,
      views: item.views,
    })),
  },
  {
    key: 'operating_systems',
    filter: 'os',
    title: 'Operating systems',
    icon: CpuChipIcon,
    items: props.data.operating_systems.map((item) => ({
      name: item.name,
      views: item.views,
    })),
  },
]);

const countryRows = computed<AudienceRow[]>(() =>
  props.data.countries.map((country) => ({
    key: country.code,
    value: country.code,
    name: countryName(country.code),
    flagSource: flagSource(country.code),
    icon: GlobeAltIcon,
    views: country.views,
  })),
);

const cityRows = computed<AudienceRow[]>(() =>
  props.data.cities.map((city) => ({
    key: `${city.country}:${city.city}`,
    value: `${city.country}:${city.city}`,
    name: city.city,
    detail: countryName(city.country),
    flagSource: flagSource(city.country),
    icon: MapPinIcon,
    views: city.views,
  })),
);

const breakdownRows = computed(() =>
  groups.value.map((group) => ({
    key: group.key,
    title: group.title,
    icon: group.icon,
    kind: group.filter,
    rows: group.items.map((item) => ({
      key: item.name,
      value: item.name,
      name: categoryLabel(group.key, item.name),
      detail: group.key === 'devices' ? `Average ${formatEngagedTime(item.avg_engaged_seconds)}` : undefined,
      icon: categoryIcon(group.key, item.name),
      brandIcon: categoryBrandIcon(group.key, item.name),
      views: item.views,
    })),
  })),
);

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
const mappedCountries = computed(() => mapShapes.value.filter((shape) => shape.views > 0));
const countryTotalViews = computed(() =>
  props.data.countries.reduce((total, item) => total + Math.max(0, item.views), 0),
);

function countryName(code: string): string {
  const normalizedCode = code.trim().toUpperCase();

  if (normalizedCode.length === 2) {
    return countryNames.of(normalizedCode) ?? isoCountries.getName(normalizedCode, 'en') ?? normalizedCode;
  }

  return normalizedCode === 'UNKNOWN' ? 'Unknown' : code;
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

function showMapPointerTooltip(shape: MapShape, event: PointerEvent): void {
  if (event.pointerType === 'touch') {
    return;
  }

  positionMapTooltip(shape, event.clientX, event.clientY, 'pointer', event.currentTarget);
}

function showMapTapTooltip(shape: MapShape, event: MouseEvent): void {
  positionMapTooltip(shape, event.clientX, event.clientY, 'tap', event.currentTarget);
}

function positionMapTooltip(
  shape: MapShape,
  clientX: number,
  clientY: number,
  source: 'pointer' | 'keyboard' | 'tap',
  target?: EventTarget | null,
): void {
  mapTooltipShape.value = shape;
  mapTooltipSource.value = source;

  if (target instanceof Element) {
    const frame = target.closest('.map-frame');

    if (frame) {
      const bounds = frame.getBoundingClientRect();
      const maxLeft = Math.max(8, bounds.width - 228);
      const maxTop = Math.max(8, bounds.height - 76);

      mapTooltipPosition.value = {
        left: Math.min(maxLeft, Math.max(8, clientX - bounds.left + 10)),
        top: Math.min(maxTop, Math.max(8, clientY - bounds.top + 10)),
      };
    }
  }
}

function clearMapPointerTooltip(): void {
  if (mapTooltipSource.value === 'pointer') {
    mapTooltipShape.value = null;
    mapTooltipSource.value = null;
  }
}

function showFirstMapTooltip(): void {
  const firstCountry = mappedCountries.value[0];

  if (firstCountry) {
    mapTooltipShape.value = firstCountry;
    mapTooltipPosition.value = { left: 8, top: 8 };
    mapTooltipSource.value = 'keyboard';
  }
}

function handleMapKeydown(event: KeyboardEvent): void {
  const isBackward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
  const isForward = event.key === 'ArrowRight' || event.key === 'ArrowDown';

  if (!isBackward && !isForward) {
    return;
  }

  event.preventDefault();
  const countries = mappedCountries.value;

  if (countries.length === 0) {
    return;
  }

  const currentIndex = mapTooltipShape.value
    ? countries.findIndex((shape) => shape.key === mapTooltipShape.value?.key)
    : -1;
  const direction = isBackward ? -1 : 1;
  const nextIndex = (currentIndex + direction + countries.length) % countries.length;
  const nextCountry = countries[nextIndex];

  if (nextCountry) {
    mapTooltipShape.value = nextCountry;
    mapTooltipPosition.value = { left: 8, top: 8 };
    mapTooltipSource.value = 'keyboard';
  }
}

function clearKeyboardMapTooltip(): void {
  if (mapTooltipSource.value === 'keyboard') {
    mapTooltipShape.value = null;
    mapTooltipSource.value = null;
  }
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

function countryFill(views: number): string {
  if (views <= 0 || mapMaximum.value <= 0) {
    return '#eff3f2';
  }

  const intensity = Math.sqrt(views / mapMaximum.value);
  const paletteIndex = Math.min(
    choroplethPalette.length - 1,
    Math.max(0, Math.ceil(intensity * choroplethPalette.length) - 1),
  );

  return choroplethPalette[paletteIndex] ?? 'var(--blue)';
}

function categoryIcon(key: GroupKey, name: string): Component {
  const normalizedName = name.toLowerCase();

  if (key === 'devices') {
    if (normalizedName.includes('mobile') || normalizedName.includes('phone')) {
      return DevicePhoneMobileIcon;
    }

    if (normalizedName.includes('tablet')) {
      return DeviceTabletIcon;
    }

    if (normalizedName.includes('desktop')) {
      return ComputerDesktopIcon;
    }

    return WindowIcon;
  }

  return key === 'browsers' ? GlobeAltIcon : CpuChipIcon;
}

function categoryBrandIcon(key: GroupKey, name: string): IconDefinition | undefined {
  const normalizedName = name.toLowerCase();

  if (key === 'browsers') {
    if (normalizedName.includes('chrome') || normalizedName.includes('chromium')) {
      return faChrome;
    }

    if (normalizedName.includes('edge')) {
      return faEdge;
    }

    if (normalizedName.includes('firefox')) {
      return faFirefoxBrowser;
    }

    if (normalizedName.includes('safari')) {
      return faSafari;
    }

    if (normalizedName.includes('opera')) {
      return faOpera;
    }
  }

  if (key === 'operating_systems') {
    if (normalizedName.includes('android')) {
      return faAndroid;
    }

    if (normalizedName.includes('ios') || normalizedName.includes('ipados') || normalizedName.includes('mac')) {
      return faApple;
    }

    if (normalizedName.includes('windows')) {
      return faWindows;
    }

    if (normalizedName.includes('linux')) {
      return faLinux;
    }
  }

  return undefined;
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
</script>

<template>
  <section class="audience-section" aria-labelledby="audience-heading">
    <h2 id="audience-heading" class="audience-section-title">
      <UsersIcon class="h-5 w-5" aria-hidden="true" />
      Audience
    </h2>

    <div class="audience-geography-grid">
      <figure class="panel audience-card audience-map-card" aria-labelledby="audience-map-title">
        <div class="audience-card-heading">
          <div class="audience-card-title-row">
            <GlobeAltIcon class="h-4 w-4 audience-card-icon" aria-hidden="true" />
            <h3 id="audience-map-title" class="audience-card-title">Page views by country</h3>
          </div>
          <p class="audience-card-description">{{ formatNumber(countryTotalViews) }} reported page views</p>
        </div>

        <div class="map-frame">
          <svg
            v-if="mapFeatures"
            class="world-map"
            viewBox="0 0 860 360"
            role="group"
            aria-labelledby="audience-map-title"
            aria-describedby="audience-map-instructions"
            preserveAspectRatio="xMidYMid meet"
            tabindex="0"
            @focus="showFirstMapTooltip"
            @blur="clearKeyboardMapTooltip"
            @keydown="handleMapKeydown"
          >
            <path
              v-for="shape in mapShapes"
              :key="shape.key"
              :d="shape.path"
              :fill="countryFill(shape.views)"
              :data-country-code="shape.code"
              class="map-country"
              @pointerenter="showMapPointerTooltip(shape, $event)"
              @pointermove="showMapPointerTooltip(shape, $event)"
              @pointerleave="clearMapPointerTooltip"
              @click.stop="showMapTapTooltip(shape, $event)"
            ></path>
          </svg>
          <div v-else class="map-loading" role="status">
            <span>{{ mapLoadFailed ? 'Map unavailable' : 'Loading map…' }}</span>
          </div>
          <p id="audience-map-instructions" class="sr-only">
            Focus the map and use the arrow keys to inspect countries with page views. On a touch screen, tap a country.
          </p>
          <div
            v-if="mapTooltipShape"
            class="map-tooltip"
            role="status"
            aria-live="polite"
            aria-atomic="true"
            :style="{ left: `${mapTooltipPosition.left}px`, top: `${mapTooltipPosition.top}px` }"
          >
            <strong>{{ mapTooltipShape.name }}</strong>
            <span>{{ formatNumber(mapTooltipShape.views) }} page views</span>
            <span>{{ formatPercent(mapTooltipShape.views, data.summary.views) }} of all views</span>
          </div>
        </div>

        <div class="map-legend" role="img" aria-label="Map colour scale from fewer to more views">
          <span>Fewer</span>
          <span
            v-for="color in choroplethPalette"
            :key="color"
            class="map-legend-step"
            :style="{ backgroundColor: color }"
          />
          <span>More</span>
        </div>

        <figcaption class="map-attribution">
          Map data:
          <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>
          via world-atlas. Flags:
          <a href="https://openmoji.org/" target="_blank" rel="noreferrer">OpenMoji</a>
          (CC BY-SA 4.0), bundled locally.
        </figcaption>
      </figure>

      <AudienceRows
        title="Top countries"
        description="Page views by country"
        kind="country"
        :icon="GlobeAltIcon"
        :rows="countryRows"
        :total-views="data.summary.views"
        :filters="filters"
        empty-text="No country data for this period."
        @filter="emit('filter', $event)"
      />

      <AudienceRows
        title="Top cities"
        description="Page views by city"
        kind="city"
        :icon="MapPinIcon"
        :rows="cityRows"
        :total-views="data.summary.views"
        :filters="filters"
        empty-text="No city data for this period."
        @filter="emit('filter', $event)"
      />
    </div>

    <div class="audience-breakdown-grid">
      <AudienceRows
        v-for="group in breakdownRows"
        :key="group.key"
        :title="group.title"
        description="Filter page views by category"
        :kind="group.kind"
        :icon="group.icon"
        :rows="group.rows"
        :total-views="data.summary.views"
        :filters="filters"
        :empty-text="`No ${group.title.toLowerCase()} data for this period.`"
        @filter="emit('filter', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.audience-section {
  display: grid;
  gap: 12px;
  min-width: 0;
}

.audience-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  font-size: 16px;
  font-weight: 650;
}

.audience-section-title svg {
  color: var(--blue);
}

.audience-geography-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  align-items: stretch;
  min-width: 0;
}

.audience-map-card {
  grid-column: span 2;
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 0;
  padding: 14px;
  border-radius: 6px;
}

.audience-card-heading {
  margin-bottom: 8px;
}

.audience-card-title-row {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.audience-card-icon {
  flex: 0 0 auto;
  color: var(--blue);
}

.audience-card-title {
  min-width: 0;
  color: var(--ink);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.25;
}

.audience-card-description {
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}

.map-frame {
  position: relative;
  width: 100%;
  aspect-ratio: 860 / 360;
  overflow: hidden;
  border-radius: 4px;
  background: var(--panel);
}

.world-map {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 4px;
  outline: none;
}

.world-map:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: -3px;
}

.map-country {
  stroke: var(--panel);
  stroke-width: 0.8px;
  stroke-linejoin: round;
  outline: none;
}

.map-country:hover,
.map-country:focus-visible {
  stroke: var(--ink);
  stroke-width: 1.6px;
}

.map-country {
  cursor: crosshair;
}

.map-tooltip {
  position: absolute;
  z-index: 2;
  display: grid;
  gap: 2px;
  max-width: min(220px, calc(100% - 16px));
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  box-shadow: var(--shadow);
  color: var(--ink);
  font-size: 11px;
  line-height: 1.25;
  pointer-events: none;
}

.map-tooltip strong {
  font-size: 12px;
  font-weight: 650;
}

.map-tooltip span {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.map-loading {
  display: grid;
  width: 100%;
  height: 100%;
  min-height: 150px;
  place-items: center;
  color: var(--muted);
  font-size: 12px;
}

.map-legend {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  color: var(--muted);
  font-size: 10px;
}

.map-legend-step {
  width: 12px;
  height: 8px;
  border-radius: 2px;
}

.map-attribution {
  margin-top: auto;
  padding-top: 6px;
  color: var(--subtle);
  font-size: 9px;
  line-height: 1.4;
}

.map-attribution a {
  color: var(--muted);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.audience-breakdown-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  align-items: stretch;
  min-width: 0;
}

@media (max-width: 1100px) {
  .audience-geography-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .audience-geography-grid,
  .audience-breakdown-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .audience-map-card {
    grid-column: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .map-country {
    transition: none;
  }
}
</style>
