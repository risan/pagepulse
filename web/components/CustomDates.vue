<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, ArrowRightIcon } from '@lucide/vue';
import { minDate, maxDate, parseDate, type DateValue } from '@internationalized/date';
import {
  PopoverRoot,
  PopoverTrigger,
  PopoverContent,
  PopoverPortal,
  RangeCalendarRoot,
  RangeCalendarGrid,
  RangeCalendarCell,
  RangeCalendarCellTrigger,
  RangeCalendarPrev,
  RangeCalendarNext,
  type DateRange,
} from 'reka-ui';
import { useRoute } from 'vue-router';
import { queryString } from '../dashboard-data';
import { DAY_MS, dateRangeError, localDate } from '../../src/report-dates';
import type { Breakdown } from '../../src/types';

const props = defineProps<{ data: Breakdown | null; selected: boolean; label?: string }>();
const emit = defineEmits<{ apply: [dates: { from: string; to: string; period: 'custom'; back: null }] }>();
const route = useRoute();
const open = ref(false);
const first = parseDate('1970-01-01');
const today = shallowRef(first);
const month = shallowRef<DateValue>(first);
const range = shallowRef<DateRange>({ start: undefined, end: undefined });
const months = Array.from({ length: 12 }, (_, i) => new Date(2020, i, 1).toLocaleString('en-US', { month: 'long' }));
const anchor = computed(() => (range.value.end ? undefined : range.value.start));
const min = computed(() => maxDate(first, anchor.value?.subtract({ days: 365 })) ?? first);
const max = computed(() => minDate(today.value, anchor.value?.add({ days: 365 })) ?? today.value);
const years = computed(() => Array.from({ length: max.value.year - min.value.year + 1 }, (_, i) => max.value.year - i));
const dates = computed(() => ({ from: range.value.start?.toString() ?? '', to: range.value.end?.toString() ?? '' }));
const error = computed(() => dateRangeError(dates.value, today.value.toString()));
const days = computed(() => 1 + (Date.parse(dates.value.to) - Date.parse(dates.value.from)) / DAY_MS);

function toggle(show: boolean) {
  open.value = show;
  if (!show) {
    return;
  }

  const now = new Date();
  today.value = parseDate(localDate(now, -now.getTimezoneOffset()));
  const { data } = props;
  const from = queryString(route.query, 'from');
  const to = queryString(route.query, 'to');
  if (props.selected && from && to && !dateRangeError({ from, to }, today.value.toString())) {
    range.value = { start: parseDate(from), end: parseDate(to) };
  } else if (data && data.period !== 'all') {
    const start = localDate(new Date(data.range.from), data.tz_offset);
    const end = localDate(new Date(Date.parse(data.range.to) - (data.ongoing ? 0 : 1)), data.tz_offset);
    range.value = { start: parseDate(start), end: parseDate(end) };
  } else {
    range.value = { start: today.value.subtract({ days: 6 }), end: today.value };
  }

  month.value = range.value.end ?? today.value;
}

function changeMonth(field: 'month' | 'year', event: Event) {
  const next = month.value.set({ [field]: Number((event.target as HTMLSelectElement).value), day: 1 });
  setMonth(next);
}

function setMonth(next: DateValue) {
  // The previous-month button targets the first, which can precede the 366-day window.
  month.value = minDate(max.value, maxDate(min.value, next) ?? next);
}

function labelDate(date: DateValue | undefined) {
  return date ? `${months[date.month - 1].slice(0, 3)} ${date.day}, ${date.year}` : 'End date';
}

function apply() {
  if (error.value) {
    return;
  }

  emit('apply', { back: null, period: 'custom', ...dates.value });
  open.value = false;
}
</script>

<template>
  <PopoverRoot :open="open" @update:open="toggle">
    <PopoverTrigger
      :class="label ? 'date-field' : 'period-tab'"
      :aria-label="label ? 'Change dates, ' + label : 'Custom dates'"
      :aria-current="!label && selected ? 'page' : undefined"
    >
      <CalendarDaysIcon :size="15" aria-hidden="true" /><span :aria-live="label ? 'polite' : undefined">{{
        label || 'Custom'
      }}</span>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="range-picker"
        aria-label="Custom dates"
        :align="label ? 'start' : 'end'"
        :side-offset="7"
        :collision-padding="8"
      >
        <div class="selection" aria-live="polite">
          <span>{{ labelDate(range.start) }}</span><ArrowRightIcon :size="14" />
          <span :class="{ pending: !range.end }">{{ labelDate(range.end) }}</span>
        </div>
        <RangeCalendarRoot
          v-slot="{ grid, weekDays }"
          v-model="range"
          :placeholder="month"
          @update:placeholder="setMonth"
          :min-value="min"
          :max-value="max"
          calendar-label="Report dates"
          prevent-deselect
          locale="en-US"
          weekday-format="short"
          :week-starts-on="1"
        >
          <header>
            <RangeCalendarPrev class="tool-button" aria-label="Previous month"
              ><ChevronLeftIcon :size="16"
            /></RangeCalendarPrev>
            <select aria-label="Month" :value="month.month" @change="changeMonth('month', $event)">
              <option
                v-for="(name, i) in months"
                :key="name"
                :value="i + 1"
                :disabled="
                  (month.year === max.year && i + 1 > max.month) || (month.year === min.year && i + 1 < min.month)
                "
              >
                {{ name }}
              </option>
            </select>
            <select aria-label="Year" :value="month.year" @change="changeMonth('year', $event)">
              <option v-for="year in years" :key="year" :value="year">{{ year }}</option>
            </select>
            <RangeCalendarNext class="tool-button" aria-label="Next month"
              ><ChevronRightIcon :size="16"
            /></RangeCalendarNext>
          </header>
          <RangeCalendarGrid v-for="view in grid" :key="view.value.toString()">
            <thead>
              <tr>
                <th v-for="day in weekDays" :key="day">{{ day }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="week in view.rows" :key="week[0].toString()">
                <RangeCalendarCell v-for="day in week" :key="day.toString()" :date="day">
                  <RangeCalendarCellTrigger class="day" :day="day" :month="view.value" />
                </RangeCalendarCell>
              </tr>
            </tbody>
          </RangeCalendarGrid>
        </RangeCalendarRoot>
        <footer>
          <span role="status">{{
            !range.end ? 'Up to 366 days' : error || (days === 1 ? '1 day' : days + ' days')
          }}</span>
          <button class="btn" type="button" @click="open = false">Cancel</button>
          <button class="btn btn-primary" type="button" aria-label="Apply dates" :disabled="!!error" @click="apply">
            Apply
          </button>
        </footer>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.period-tab,
.date-field {
  gap: 6px;
}
.date-field {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--toolbar-height);
  line-height: 1.2;
  color: var(--ink);
  font-weight: 550;
  padding: 4px 10px;
  background: white;
  cursor: pointer;
  border-block: 1px solid var(--line-strong);
}
.date-field:hover,
.date-field[data-state='open'] {
  background: var(--accent-wash);
  color: var(--accent-dark);
}
:global(.range-picker) {
  z-index: 50;
  width: min(278px, calc(100vw - 16px));
  max-height: var(--reka-popover-content-available-height);
  overflow-y: auto;
  background: white;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 9px;
  box-shadow:
    0 8px 28px rgb(19 34 56 / 14%),
    var(--shadow);
  font-size: 12px;
}
.selection,
header,
footer {
  display: flex;
  align-items: center;
  gap: 6px;
}
.selection {
  background: var(--accent-wash);
  color: var(--accent-dark);
  border-radius: 7px;
  font-weight: 600;
  padding: 5px 6px;
  justify-content: space-evenly;
}
.pending {
  color: var(--muted);
  font-weight: 400;
}
header {
  margin: 6px 0 2px;
  justify-content: space-between;
}
header .tool-button {
  width: 24px;
  height: 24px;
  border: 0;
}
select {
  padding: 2px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 5px;
}
select:hover {
  background: var(--canvas);
}
table {
  width: 100%;
  table-layout: fixed;
  text-align: center;
  border-collapse: separate;
  border-spacing: 0 2px;
}
th {
  font-size: 11px;
  color: var(--subtle);
  font-weight: 550;
  padding-block: 1px;
}
.day {
  display: grid;
  place-items: center;
  height: 26px;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}
.day[data-outside-view] {
  color: var(--subtle);
}
.day[data-disabled] {
  color: var(--line-strong);
  cursor: default;
}
.day[data-today] {
  text-decoration: underline;
  text-underline-offset: 4px;
}
.day:is([data-selected], [data-highlighted]) {
  color: var(--accent-dark);
  background: var(--accent-wash);
}
.day:is([data-selection-start], [data-highlighted-start]),
td:first-child .day {
  border-radius: 7px 0 0 7px;
}
.day:is([data-selection-end], [data-highlighted-end]),
td:last-child .day {
  border-top-right-radius: 7px;
  border-bottom-right-radius: 7px;
}
.day:not([data-disabled]):hover {
  background: #e2e3f7;
  border-radius: 7px;
}
.day:is([data-selection-start], [data-selection-end], [data-highlighted-end], [data-highlighted-start]):not(
    [data-disabled]
  ) {
  background: var(--accent);
  color: white;
  font-weight: 600;
}
.day:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  position: relative;
}
footer {
  border-top: 1px solid var(--line);
  margin-top: 5px;
  padding-top: 7px;
}
footer span {
  flex: 1;
  color: var(--muted);
  font-size: 12px;
}
footer .btn {
  min-height: 27px;
  padding: 4px 9px;
  border-radius: 5px;
}
@media (pointer: coarse) {
  .day {
    height: 30px;
  }
  footer .btn {
    min-height: 30px;
  }
}
@media (max-width: 450px) {
  .period-tab span {
    display: none;
  }
  .date-field {
    flex: 1;
    padding-inline: 4px;
  }
}
@media (max-width: 360px) {
  .date-field svg {
    display: none;
  }
}
</style>
