<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { SearchIcon, HistoryIcon } from '@lucide/vue';
import type { Breakdown } from '../../src/types';
import { api } from '../api';
import { useLocalList, validPage, type RecentPage } from '../local-reports';
import ReportDialog from './ReportDialog.vue';

const props = defineProps<{ data: Breakdown; account: string | null }>();
const emit = defineEmits<{ filter: [patch: Record<string, string | null>] }>();
const { items: recent, save, error: storageError } = useLocalList('recent', props.data.site, props.account, validPage);
const open = ref(false);
const search = ref('');
const query = computed(() => search.value.trim());
const results = ref<RecentPage[]>([]);
const more = ref(false);
const offset = ref(0);
const busy = ref(false);
const error = ref('');
const visible = computed(() => (query.value ? results.value : recent.value));

function remember(page: RecentPage) {
  if (!props.account || (recent.value[0]?.slug === page.slug && recent.value[0].path === page.path)) {
    return;
  }

  void save((current) =>
    [{ slug: page.slug, path: page.path }, ...current.filter((item) => item.slug !== page.slug)].slice(0, 8),
  );
}

watch(
  [() => props.data.page, () => props.data.pages.find((item) => item.slug === props.data.page)?.path],
  ([slug, path]) => {
    if (slug) {
      const fallback =
        recent.value.find((item) => item.slug === slug)?.path ?? (slug.startsWith('/') ? slug : '/' + slug);
      remember({ slug, path: path ?? fallback });
    }
  },
  { immediate: true },
);

function show() {
  search.value = '';
  open.value = true;
}

function shortcut(e: KeyboardEvent) {
  if (
    e.key !== '/' ||
    e.defaultPrevented ||
    e.repeat ||
    e.isComposing ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]') ||
    (e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.closest('input,select,textarea,[role="textbox"],[role="combobox"]')))
  ) {
    return;
  }

  e.preventDefault();
  show();
}

function choose(page: RecentPage) {
  remember(page);
  open.value = false;
  emit('filter', { page: page.slug, excludePage: null });
}

watch(query, () => {
  offset.value = 0;
});
watch([open, query, offset], ([shown, q, start], _, cleanup) => {
  error.value = '';
  results.value = [];
  more.value = false;
  busy.value = shown && !!q;
  if (!busy.value) {
    return;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(async () => {
    const params = new URLSearchParams({ site: props.data.site, q, offset: String(start) });
    try {
      const response = await api<{ pages: RecentPage[]; more: boolean }>('/dashboard/api/pages?' + params, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        results.value = response.pages;
        more.value = response.more;
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        error.value = reason instanceof Error ? reason.message : 'Search failed.';
      }
    } finally {
      if (!controller.signal.aborted) {
        busy.value = false;
      }
    }
  }, 250);
  cleanup(() => {
    clearTimeout(timer);
    controller.abort();
  });
});

onMounted(() => window.addEventListener('keydown', shortcut));
onBeforeUnmount(() => window.removeEventListener('keydown', shortcut));
</script>
<template>
  <button
    class="btn report-action"
    title="Search all pages (/)"
    type="button"
    aria-haspopup="dialog"
    aria-keyshortcuts="/"
    aria-label="Search all pages"
    @click="show"
  >
    <SearchIcon :size="14" /><span>Find page</span><kbd>/</kbd>
  </button>
  <ReportDialog
    v-if="open"
    title="Search all pages"
    description="Search this site's entire history. Opening a page keeps your dates and other filters."
    @close="open = false"
  >
    <input
      type="search"
      v-model="search"
      maxlength="256"
      aria-label="Page path or slug"
      placeholder="Page path or slug"
      autofocus
      @keydown.enter.prevent="!busy && visible.length && choose(visible[0])"
    />
    <div class="status" role="status">
      <template v-if="!query">
        <span><HistoryIcon :size="14" />Recently viewed</span>
        <button v-if="recent.length || (storageError && account)" @click="save(null)" type="button">
          Clear history
        </button>
      </template>
      <template v-else>{{
        busy ? 'Searching…' : error || (results.length ? 'Matching pages' : 'No matching pages.')
      }}</template>
    </div>
    <p v-if="!query && storageError" role="alert">{{ storageError }}</p>
    <p v-else-if="!query && !recent.length">Open a page report to see it here.</p>
    <button v-for="page in visible" :key="page.slug" class="match" type="button" @click="choose(page)">
      {{ page.path }}<small v-if="page.path.replace(/^\/+|\/+$/g, '') !== page.slug">{{ page.slug }}</small>
    </button>
    <footer v-if="query && (offset || more)">
      <button class="btn" type="button" :disabled="!offset || busy" @click="offset -= 10">Previous</button>
      <button class="btn" type="button" :disabled="!more || busy" @click="offset += 10">Next</button>
    </footer>
  </ReportDialog>
</template>
<style scoped>
kbd {
  font: inherit;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--muted);
}
.status,
footer,
.status span {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.status,
p,
small {
  color: var(--muted);
  font-size: 12px;
}
.status,
footer {
  margin: 12px 0 6px;
}
.status button,
.match {
  cursor: pointer;
  color: var(--accent);
}
.match {
  display: block;
  text-align: left;
  width: 100%;
  padding: 8px 4px;
  border-top: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.match:hover,
.match:focus-visible {
  background: var(--canvas);
}
small {
  display: block;
}
</style>
