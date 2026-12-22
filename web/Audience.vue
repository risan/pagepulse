<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch, shallowRef, type Component } from 'vue';
import { useRoute } from 'vue-router';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { FeatureCollection } from 'geojson';
import isoCountries from 'i18n-iso-countries';
import englishLocale from 'i18n-iso-countries/langs/en.json';
import { brandImage } from './brand-image';
import Brave from '@iconify-icons/logos/brave';
import Vivaldi from '@iconify-icons/logos/vivaldi-icon';
import Android from '@iconify-icons/logos/android-icon';
import Apple from '@iconify-icons/logos/apple';
import Chrome from '@iconify-icons/logos/chrome';
import Edge from '@iconify-icons/logos/microsoft-edge';
import FirefoxBrowser from '@iconify-icons/logos/firefox';
import Linux from '@iconify-icons/logos/linux-tux';
import Opera from '@iconify-icons/logos/opera';
import Safari from '@iconify-icons/logos/safari';
import Windows from '@iconify-icons/logos/microsoft-windows-icon';
import CardHelp from './components/CardHelp.vue';
import Tip from './components/Tip.vue';
import { countryCenter, longitudeDelta, cityCenter, clampZoom, maxZoom, type CityCenters } from './globe';
import type { GeoProjection } from 'd3-geo';
import {
  PlusIcon,
  MinusIcon,
  RotateCcwIcon,
  EarthIcon,
  AppWindowMacIcon,
  MonitorIcon,
  CpuIcon,
  SmartphoneIcon,
  TabletIcon,
  GlobeIcon,
  MapPinIcon,
  AppWindowIcon,
} from '@lucide/vue';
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
  feature: CountryFeature;
}

type CountryFeature = FeatureCollection['features'][number];

isoCountries.registerLocale(englishLocale);

const route = useRoute();
const numberFormatter = new Intl.NumberFormat('en-US');
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const choroplethPalette = ['#d4e6fa', '#aacdf2', '#7baae1', '#5387c5', '#345d9c'];
const center = ref<[number, number]>([15, 24]);
const projection = shallowRef<GeoProjection>();
const zoom = ref(1);
const selected = ref<string>();
const countryFallback = ref(false);
const cityTooltipOpen = ref(false);
const cityZoom = 4;
let cities: Promise<CityCenters> | undefined;
const rotating = ref(false);
let animation = 0;
let drag: { id: number; x: number; y: number; lon: number; lat: number } | undefined;
let moved = false;
const outlineCenters = shallowRef(new Map<string, [number, number]>());
const mapFeatures = shallowRef<FeatureCollection | null>(null);
const mapPathGenerator = shallowRef<((country: CountryFeature) => string | null) | null>(null);
const mapLoadFailed = ref(false);
const mapTooltipShape = ref<MapShape | null>(null);
const mapTooltipPosition = ref({ left: 8, top: 8 });
const mapTooltipSource = ref<'pointer' | 'tap' | null>(null);

const flagAssets = import.meta.glob<string>('../node_modules/country-flag-emoji-json/dist/images/*.svg', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

onMounted(async () => {
  window.addEventListener('keydown', dismissTooltipOnEscape);
  try {
    const [{ default: world }, { feature }, { geoOrthographic, geoPath, geoCentroid }] = await Promise.all([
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

    projection.value = geoOrthographic().scale(196).translate([200, 200]).precision(0.5);
    mapPathGenerator.value = geoPath(projection.value);
    const centers = new Map<string, [number, number]>();
    for (const country of mapCountries) {
      const code = isoCountries.numericToAlpha2(String(country.id ?? '').padStart(3, '0'));
      if (code && !countryCenter(code)) {
        centers.set(code, geoCentroid(country));
      }
    }

    outlineCenters.value = centers;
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
    icon: MonitorIcon,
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
    icon: AppWindowMacIcon,
    items: props.data.browsers.map((item) => ({
      name: item.name,
      views: item.views,
    })),
  },
  {
    key: 'operating_systems',
    filter: 'os',
    title: 'Operating systems',
    icon: CpuIcon,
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
    icon: GlobeIcon,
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

  return mapFeatures.value.features.map((country) => {
    const numericCode = String(country.id ?? '').padStart(3, '0');
    const code = isoCountries.numericToAlpha2(numericCode) ?? null;

    return {
      key: code ?? country.properties?.name,
      code,
      name: code ? countryName(code) : 'Unmapped country',
      views: viewsByNumericCode.get(numericCode) ?? 0,
      feature: country,
    };
  });
});

const mapMaximum = computed(() => Math.max(0, ...countryRows.value.map((row) => row.views)));
const globePaths = computed(() => {
  const path = mapPathGenerator.value;
  if (!path || !projection.value) {
    return [];
  }

  const [lon, lat] = center.value;
  projection.value.rotate([-lon, -lat]).scale(196 * zoom.value);
  return mapShapes.value.flatMap((shape) => {
    const d = path(shape.feature);
    return d ? [{ shape, d }] : [];
  });
});

const locations = computed(() => {
  const centers = new Map<string, [number, number]>();
  for (const row of countryRows.value) {
    const point = countryCenter(row.key) ?? outlineCenters.value.get(row.key);
    if (point) {
      centers.set(row.key, point);
    }
  }

  return centers;
});
const locatedRows = computed(() => countryRows.value.filter((row) => locations.value.has(row.key)));
const selectedCity = computed(() => cityRows.value.find((row) => row.key === selected.value));
const highlighted = computed(() => selectedCity.value ?? countryRows.value.find((row) => row.key === selected.value));
const cityMarker = computed(() => {
  if (!mapFeatures.value || rotating.value || countryFallback.value) {
    return undefined;
  }

  return selectedCity.value;
});

function showCityTooltip() {
  mapTooltipShape.value = null;
  cityTooltipOpen.value = true;
}

function handleMarkerHover(event: PointerEvent) {
  if (drag || event.pointerType === 'touch') {
    return;
  }

  if (event.type === 'pointerenter') {
    showCityTooltip();
  } else {
    cityTooltipOpen.value = false;
  }
}

function dismissTooltipOnEscape(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    cityTooltipOpen.value = false;
    mapTooltipShape.value = null;
  }
}

function endCityPreview(key: string) {
  if (selected.value === key) {
    cityTooltipOpen.value = false;
  }
}

function stopMotion() {
  cancelAnimationFrame(animation);
  rotating.value = false;
  mapTooltipShape.value = null;
}

function previewCountry(code: string, animate = true) {
  const point = locations.value.get(code);
  if (drag) {
    return;
  }

  if (!point) {
    stopMotion();
    selected.value = undefined;
    return;
  }

  selected.value = code;
  countryFallback.value = false;
  moveTo(point, animate ? 1.8 : 1, animate);
}

async function previewCity(key: string) {
  if (drag) {
    return;
  }

  showCityTooltip();
  if (selectedCity.value?.key === key && !countryFallback.value && (rotating.value || zoom.value === cityZoom)) {
    return;
  }

  stopMotion();
  selected.value = key;
  rotating.value = true;
  countryFallback.value = false;
  cities ??= fetch(import.meta.env.BASE_URL + 'assets/city-centers.json')
    .then((response) => {
      if (!response.ok) {
        throw new Error('City coordinates unavailable');
      }

      return response.json() as Promise<CityCenters>;
    })
    .catch(() => {
      cities = undefined;
      return {};
    });

  const point = cityCenter(await cities, key);
  if (selected.value !== key || drag) {
    return;
  }

  const country = key.split(':')[0];
  const location = point ?? countryCenter(country) ?? outlineCenters.value.get(country);
  if (!location) {
    selected.value = undefined;
    rotating.value = false;
    return;
  }

  countryFallback.value = !point;
  moveTo(location, point ? cityZoom : 1.8, true);
}

function moveTo(location: [number, number], targetZoom: number, animate: boolean) {
  stopMotion();
  rotating.value = true;
  const startZoom = zoom.value;
  const [lon, lat] = location;
  const [startLon, startLat] = center.value;
  const delta = longitudeDelta(startLon, lon);
  const start = performance.now();
  const instant = !animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function rotate(time: number) {
    const t = instant ? 1 : Math.min(1, Math.max(0, time - start) / 460);
    const eased = 1 - (1 - t) ** 3;
    zoom.value = startZoom + (targetZoom - startZoom) * eased;
    center.value = [startLon + delta * eased, startLat + (lat - startLat) * eased];
    if (t < 1) {
      animation = requestAnimationFrame(rotate);
    } else {
      center.value = [lon, lat];
      rotating.value = false;
    }
  }

  rotate(start);
}

function resetGlobe() {
  stopMotion();
  selected.value = undefined;
  const first = locatedRows.value[0];
  if (first) {
    previewCountry(first.key, false);
  } else {
    moveTo([15, 24], 1, false);
  }
}

function changeZoom(factor: number) {
  if (rotating.value) {
    selected.value = undefined;
  }

  stopMotion();
  zoom.value = clampZoom(zoom.value * factor);
}

watch(locatedRows, resetGlobe, { immediate: true });
onUnmounted(() => {
  window.removeEventListener('keydown', dismissTooltipOnEscape);
  selected.value = undefined;
  stopMotion();
});

function startDrag(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) {
    return;
  }

  if (rotating.value) {
    selected.value = undefined;
    stopMotion();
  }

  moved = false;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, lon: center.value[0], lat: center.value[1] };
}

function rotateGlobe(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) {
    return;
  }

  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!moved && Math.hypot(dx, dy) < 4) {
    return;
  }

  const svg = event.currentTarget as SVGSVGElement;
  svg.setPointerCapture(event.pointerId);
  moved = true;
  selected.value = undefined;
  stopMotion();
  const degrees = 160 / (svg.clientWidth * zoom.value);
  center.value = [drag.lon - dx * degrees, Math.max(-90, Math.min(90, drag.lat + dy * degrees))];
}

const countryTotalViews = computed(() =>
  props.data.countries.reduce((total, item) => total + Math.max(0, item.views), 0),
);

function countryName(code: string): string {
  const normalizedCode = code.trim().toUpperCase();

  if (normalizedCode === 'T1') {
    return 'Tor network';
  }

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
  if (drag || event.pointerType === 'touch') {
    return;
  }

  positionMapTooltip(shape, event.clientX, event.clientY, 'pointer', event.currentTarget);
}

function showMapTapTooltip(shape: MapShape, event: MouseEvent): void {
  if (!moved) {
    positionMapTooltip(shape, event.clientX, event.clientY, 'tap', event.currentTarget);
  }
}

function positionMapTooltip(
  shape: MapShape,
  clientX: number,
  clientY: number,
  source: 'pointer' | 'tap',
  target?: EventTarget | null,
): void {
  cityTooltipOpen.value = false;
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

function handleMapKeydown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  if (['+', '=', '-', 'Home'].includes(event.key)) {
    event.preventDefault();
    if (event.key === 'Home') {
      resetGlobe();
    } else {
      changeZoom(event.key === '-' ? 1 / 1.4 : 1.4);
    }

    return;
  }

  const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
  const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
  const rows = locatedRows.value;
  if ((!backward && !forward) || !rows.length) {
    return;
  }

  event.preventDefault();
  const index = rows.findIndex((row) => row.key === selected.value);
  const next = index < 0 ? 0 : (index + (backward ? -1 : 1) + rows.length) % rows.length;
  previewCountry(rows[next].key);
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
    return '#dce3ed';
  }

  const intensity = Math.sqrt(views / mapMaximum.value);
  const paletteIndex = Math.min(
    choroplethPalette.length - 1,
    Math.max(0, Math.ceil(intensity * choroplethPalette.length) - 1),
  );

  return choroplethPalette[paletteIndex] ?? 'var(--accent)';
}

function categoryIcon(key: GroupKey, name: string): Component {
  const normalizedName = name.toLowerCase();

  if (key === 'devices') {
    if (normalizedName.includes('mobile') || normalizedName.includes('phone')) {
      return SmartphoneIcon;
    }

    if (normalizedName.includes('tablet')) {
      return TabletIcon;
    }

    if (normalizedName.includes('desktop')) {
      return MonitorIcon;
    }

    return AppWindowIcon;
  }

  return key === 'browsers' ? GlobeIcon : CpuIcon;
}

function categoryBrandIcon(key: GroupKey, name: string): string | undefined {
  const normalizedName = name.toLowerCase();

  if (key === 'browsers') {
    if (normalizedName.includes('brave')) {
      return brandImage(Brave);
    }

    if (normalizedName.includes('vivaldi')) {
      return brandImage(Vivaldi);
    }

    if (normalizedName.includes('chrome') || normalizedName.includes('chromium')) {
      return brandImage(Chrome);
    }

    if (normalizedName.includes('edge')) {
      return brandImage(Edge);
    }

    if (normalizedName.includes('firefox')) {
      return brandImage(FirefoxBrowser);
    }

    if (normalizedName.includes('safari')) {
      return brandImage(Safari);
    }

    if (normalizedName.includes('opera')) {
      return brandImage(Opera);
    }
  }

  if (key === 'operating_systems') {
    if (normalizedName.includes('android')) {
      return brandImage(Android);
    }

    if (normalizedName.includes('ios') || normalizedName.includes('ipados') || normalizedName.includes('mac')) {
      return brandImage(Apple);
    }

    if (normalizedName.includes('windows')) {
      return brandImage(Windows);
    }

    if (normalizedName.includes('linux')) {
      return brandImage(Linux);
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
  <section class="audience-section" aria-label="Audience">
    <div class="report-grid">
      <figure class="panel audience-card audience-map-card" aria-labelledby="audience-map-title">
        <div class="map-header">
          <div class="audience-card-heading">
            <div class="card-heading">
              <h2 id="audience-map-title" class="section-title">
                <EarthIcon aria-hidden="true" />
                Visitor map
              </h2>
              <CardHelp
                title="Visitor map"
                text="Color shows page views by country. A visitor can contribute multiple views. Hover over a country or city in the lists to focus the globe."
              />
            </div>
            <p class="audience-card-description">{{ formatNumber(countryTotalViews) }} page views</p>
          </div>

          <div v-if="mapFeatures" class="zoom-controls" role="group" aria-label="Globe controls">
            <Tip text="Zoom out">
              <button type="button" aria-label="Zoom out" :disabled="zoom <= 1" @click="changeZoom(1 / 1.4)">
                <MinusIcon aria-hidden="true" />
              </button>
            </Tip>
            <Tip text="Reset globe">
              <button type="button" aria-label="Reset globe" @click="resetGlobe">
                <RotateCcwIcon aria-hidden="true" />
              </button>
            </Tip>
            <Tip text="Zoom in">
              <button type="button" aria-label="Zoom in" :disabled="zoom >= maxZoom" @click="changeZoom(1.4)">
                <PlusIcon aria-hidden="true" />
              </button>
            </Tip>
          </div>
        </div>
        <div class="map-frame">
          <svg
            v-if="mapFeatures"
            class="world-map"
            viewBox="0 0 400 400"
            role="group"
            aria-labelledby="audience-map-title"
            aria-describedby="audience-map-instructions"
            preserveAspectRatio="xMidYMid meet"
            tabindex="0"
            @pointerdown="startDrag"
            @pointermove="rotateGlobe"
            @pointerup="drag = undefined"
            @pointercancel="drag = undefined"
            @pointerleave="
              drag = undefined;
              mapTooltipShape = null;
            "
            @keydown="handleMapKeydown"
            @click="cityTooltipOpen = false"
          >
            <defs>
              <clipPath id="globe-horizon"><circle cx="200" cy="200" r="196" /></clipPath>
            </defs>
            <circle cx="200" cy="200" r="196" fill="#f5f9ff" stroke="#d7e1ed" />
            <g clip-path="url(#globe-horizon)">
              <path
                v-for="{ shape, d } in globePaths"
                :key="shape.key"
                :d="d"
                :fill="countryFill(shape.views)"
                :data-country-code="shape.code"
                class="map-country"
                @pointerenter="showMapPointerTooltip(shape, $event)"
                @pointermove="showMapPointerTooltip(shape, $event)"
                @pointerleave="clearMapPointerTooltip"
                @click.stop="showMapTapTooltip(shape, $event)"
              ></path>
            </g>
            <circle
              v-if="highlighted && !rotating"
              cx="200"
              cy="200"
              r="4"
              fill="var(--ink)"
              stroke="white"
              stroke-width="1.8"
              pointer-events="none"
            />
            <circle
              v-if="cityMarker"
              class="city-hit-area"
              cx="200"
              cy="200"
              r="12"
              fill="transparent"
              @pointerenter="handleMarkerHover"
              @pointerleave="handleMarkerHover"
              @click.stop="cityTooltipOpen = !cityTooltipOpen"
            />
          </svg>
          <div v-else class="map-loading" role="status">
            <span>{{ mapLoadFailed ? 'Map unavailable' : 'Loading map…' }}</span>
          </div>
          <p id="audience-map-instructions" class="sr-only">
            Drag to rotate or use the arrow keys to inspect countries with page views. Tap a country for details. Use
            plus or minus to zoom and Home to reset.
          </p>
          <div v-if="cityMarker && cityTooltipOpen" class="map-tooltip city-tooltip" aria-hidden="true">
            <strong>{{ cityMarker.name }}</strong>
          </div>
          <div
            v-else-if="mapTooltipShape"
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

        <p class="globe-label" role="status">
          <strong v-if="highlighted">
            <span :class="{ 'sr-only': cityMarker && cityTooltipOpen }">{{ highlighted.name }} · </span>
            {{ formatNumber(highlighted.views) }} {{ highlighted.views === 1 ? 'view' : 'views' }}
            <span v-if="countryFallback"> · {{ highlighted.detail }} center</span>
          </strong>
          <span>Drag to rotate</span>
        </p>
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
          (CC BY-SA 4.0). City centers adapted from
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> (<a
            href="https://creativecommons.org/licenses/by/4.0/"
            target="_blank"
            rel="noreferrer"
            >CC BY 4.0</a
          >).
        </figcaption>
      </figure>

      <AudienceRows
        title="Top countries"
        kind="country"
        @preview="previewCountry"
        :icon="GlobeIcon"
        :rows="countryRows"
        :total-views="data.summary.views"
        :filters="filters"
        empty-text="No country data for this period."
        @filter="emit('filter', $event)"
      />

      <AudienceRows
        title="Top cities"
        kind="city"
        @preview="previewCity"
        @preview-end="endCityPreview"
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

.audience-map-card {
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

.audience-card-description {
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}

.map-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 8px;
}

.zoom-controls {
  display: flex;
  gap: 4px;
}

.zoom-controls button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--line);
  border-radius: 6px;
  color: var(--ink);
  cursor: pointer;
}

.zoom-controls button:disabled {
  opacity: 0.4;
  cursor: default;
}

.zoom-controls button:enabled:hover {
  background: var(--canvas);
  border-color: var(--line-strong);
}

.zoom-controls svg {
  width: 16px;
  height: 16px;
}

.map-frame {
  position: relative;
  width: 100%;
  height: clamp(265px, 32vw, 390px);
  margin-block: auto;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 4px;
  background: var(--panel);
}

.world-map {
  display: block;
  width: min(100%, clamp(265px, 32vw, 390px));
  aspect-ratio: 1;
  touch-action: pan-y;
  cursor: grab;
  border-radius: 50%;
  outline: none;
}

.world-map:focus-visible {
  outline: 2px solid var(--accent);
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

.world-map:active {
  cursor: grabbing;
}
.globe-label {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--muted);
  font-size: 12px;
}
.globe-label strong {
  color: var(--ink);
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

.city-tooltip {
  bottom: calc(50% + 13px);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  overflow-wrap: anywhere;
  text-align: center;
}

.city-tooltip::after {
  content: '';
  position: absolute;
  bottom: -5px;
  left: 50%;
  width: 9px;
  height: 9px;
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: var(--panel);
  transform: translateX(-50%) rotate(45deg);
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
  justify-content: center;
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
  margin-top: 10px;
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

@media (max-width: 720px) {
  .audience-breakdown-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .map-country {
    transition: none;
  }
}
</style>
