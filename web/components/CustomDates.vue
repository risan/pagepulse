<script setup lang="ts">
import { ref } from 'vue';
import { CalendarDaysIcon } from '@lucide/vue';
import { useRoute } from 'vue-router';
import { queryString } from '../dashboard-data';
import { DAY_MS, dateRangeError, localDate } from '../../src/report-dates';
import type { Breakdown } from '../../src/types';
import ReportDialog from './ReportDialog.vue';

const props = defineProps<{ data: Breakdown | null; selected: boolean }>();
const emit = defineEmits<{ apply: [dates: { from: string; to: string; period: 'custom'; back: null }] }>();
const route = useRoute();
const open = ref(false);
const today = ref('');
const from = ref('');
const to = ref('');
const error = ref('');

function show() {
  const now = new Date();
  const offset = -now.getTimezoneOffset();
  today.value = localDate(now, offset);
  const start =
    props.data && props.data.period !== 'all' ? new Date(props.data.range.from) : new Date(now.getTime() - 6 * DAY_MS);
  from.value = (props.selected && queryString(route.query, 'from')) || localDate(start, offset);
  to.value =
    (props.selected && queryString(route.query, 'to')) ||
    (props.data && !props.data.ongoing
      ? localDate(new Date(Date.parse(props.data.range.to) - 1), offset)
      : today.value);
  error.value = '';
  open.value = true;
}

function apply() {
  error.value = dateRangeError({ from: from.value, to: to.value }, today.value) ?? '';
  if (error.value) {
    return;
  }

  emit('apply', { back: null, period: 'custom', from: from.value, to: to.value });
  open.value = false;
}
</script>

<template>
  <button
    type="button"
    class="period-tab"
    aria-label="Custom dates"
    title="Custom dates"
    aria-haspopup="dialog"
    :aria-current="selected ? 'page' : undefined"
    @click="show"
  >
    <CalendarDaysIcon :size="15" aria-hidden="true" /><span>Custom</span>
  </button>
  <ReportDialog
    v-if="open"
    title="Custom dates"
    description="Select up to 366 days in your local time, including both dates."
    @close="open = false"
  >
    <form @submit.prevent="apply">
      <label>From<input type="date" v-model="from" min="1970-01-01" :max="today" required /></label>
      <label>To<input type="date" v-model="to" min="1970-01-01" :max="today" required /></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" class="btn" @click="open = false">Cancel</button>
        <button type="submit" class="btn btn-primary">Apply dates</button>
      </footer>
    </form>
  </ReportDialog>
</template>
<style scoped>
.period-tab {
  gap: 5px;
}
form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
form p,
footer {
  grid-column: 1/-1;
}
footer {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
@media (max-width: 450px) {
  form {
    grid-template-columns: 1fr;
  }
  .period-tab span {
    display: none;
  }
}
</style>
