<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { LinkIcon, CheckIcon } from '@lucide/vue';
import { breakdownRequestKey, queryString } from '../dashboard-data';
import ReportDialog from './ReportDialog.vue';
import Tip from './Tip.vue';
const route = useRoute();
const router = useRouter();
const copied = ref(false);
const fallback = ref('');
let timer: number;
function reset() {
  clearTimeout(timer);
  copied.value = false;
  fallback.value = '';
}
watch(() => route.fullPath, reset);
onBeforeUnmount(reset);

async function copy() {
  reset();
  const params = new URLSearchParams(breakdownRequestKey(route.query));
  const metric = queryString(route.query, 'metric');
  if (metric) {
    params.set('metric', metric);
  }

  const href = router.resolve({ path: '/dashboard', query: Object.fromEntries(params) }).href;
  const link = new URL(href, location.origin).href;
  try {
    await navigator.clipboard.writeText(link);
    copied.value = true;
    timer = window.setTimeout(reset, 2000);
  } catch {
    fallback.value = link;
  }
}
</script>
<template>
  <Tip :text="copied ? 'Link copied' : 'Copy report link'">
    <button type="button" class="tool-button" aria-label="Copy report link" @click="copy">
      <CheckIcon v-if="copied" :size="15" /><LinkIcon v-else :size="15" />
    </button>
  </Tip>
  <span class="sr-only" role="status">{{ copied ? 'Report link copied' : '' }}</span>
  <ReportDialog
    v-if="fallback"
    title="Copy report link"
    description="Clipboard access is unavailable. Select and copy this link."
    @close="reset"
  >
    <input
      aria-label="Report link"
      :value="fallback"
      readonly
      autofocus
      @focus="($event.target as HTMLInputElement).select()"
    />
  </ReportDialog>
</template>
