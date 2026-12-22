<script setup lang="ts">
import { ChartColumnIcon } from '@lucide/vue';
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { queryString } from '../dashboard-data';
import ReportDialog from './ReportDialog.vue';

defineProps<{ campaigns?: boolean }>();
const emit = defineEmits<{ quality: []; filter: [patch: Record<string, string | null>] }>();
const route = useRoute();
const open = ref(false);
const fields = { utm_source: 'Source', utm_medium: 'Medium', utm_campaign: 'Campaign' };
const tags = ref<Record<string, string>>({});
function show() {
  for (const key of Object.keys(fields)) {
    tags.value[key] = queryString(route.query, key) ?? '';
  }

  open.value = true;
}
function apply() {
  const patch: Record<string, string | null> = {};
  for (const key of Object.keys(fields)) {
    patch[key] = tags.value[key].trim().toLowerCase() || null;
  }

  emit('filter', patch);
  open.value = false;
}
</script>
<template>
  <div class="quality-tools">
    <button type="button" class="btn" aria-label="Traffic quality" aria-haspopup="dialog" @click="emit('quality')">
      <ChartColumnIcon :size="14" />Quality
    </button>
    <button v-if="campaigns" type="button" class="btn" aria-haspopup="dialog" @click="show">UTM filters</button>
  </div>
  <ReportDialog
    v-if="open"
    title="UTM filters"
    description="Match exact campaign tags. Leave a field blank to include any value."
    @close="open = false"
  >
    <form @submit.prevent="apply">
      <label v-for="(label, key) in fields" :key="key"
        >{{ label }}<input :placeholder="key" v-model="tags[key]" maxlength="64" autocomplete="off"
      /></label>
      <button class="btn btn-primary" type="submit">Apply filters</button>
    </form>
  </ReportDialog>
</template>
<style scoped>
.quality-tools {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.quality-tools .btn {
  min-height: 28px;
  padding: 4px 7px;
  font-size: 12px;
}
form {
  display: grid;
  gap: 12px;
}
form button {
  justify-self: end;
}
</style>
