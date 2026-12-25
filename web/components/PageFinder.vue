<script setup lang="ts">
import { nextTick, computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { SearchIcon, HistoryIcon, XIcon } from '@lucide/vue';
import { ALL_SITES } from '../../src/all-sites';
import type { Breakdown } from '../../src/types';
import { api } from '../api';
import { useLocalList, validPage, type RecentPage } from '../local-reports';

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
        recent.value.find((item) => item.slug === slug)?.path ??
        (slug.startsWith('/') || props.data.site === ALL_SITES ? slug : '/' + slug);
      remember({ slug, path: path ?? fallback });
    }
  },
  { immediate: true },
);

const finder = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
const active = ref(-1);

function clearSearch() {
  search.value = '';
  input.value?.focus();
}

function close() {
  open.value = false;
  search.value = '';
}

function outside(event: Event) {
  if (event.target instanceof Node && !finder.value?.contains(event.target)) {
    close();
  }
}

function paginate(step: number) {
  input.value?.focus();
  offset.value += step * 10;
}

function move(step: number) {
  open.value = true;
  if (!visible.value.length) {
    return;
  }

  const length = visible.value.length;
  active.value = active.value === -1 && step < 0 ? length - 1 : (active.value + step + length) % length;
  nextTick(() => document.getElementById('page-option-' + active.value)?.scrollIntoView({ block: 'nearest' }));
}

function enter(event: KeyboardEvent) {
  if (event.isComposing) {
    return;
  }

  const page = visible.value[Math.max(0, active.value)];
  if (open.value && !busy.value && page) {
    choose(page);
  } else {
    open.value = true;
  }
}

function dismiss() {
  input.value?.focus();
  close();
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
  input.value?.focus();
  open.value = true;
}

function choose(page: RecentPage) {
  remember(page);
  dismiss();
  emit('filter', { page: page.slug, excludePage: null });
}

watch(visible, () => {
  active.value = -1;
});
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

onMounted(() => {
  window.addEventListener('keydown', shortcut);
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', shortcut);
  document.removeEventListener('pointerdown', outside);
  document.removeEventListener('focusin', outside);
});
</script>
<template>
  <div ref="finder" class="finder" :class="{ expanded: open }" @keydown.esc.prevent.stop="dismiss">
    <SearchIcon :size="15" aria-hidden="true" />
    <input
      ref="input"
      type="search"
      v-model="search"
      role="combobox"
      aria-autocomplete="list"
      aria-keyshortcuts="/"
      :aria-expanded="open"
      :aria-controls="open ? 'page-options' : undefined"
      :aria-activedescendant="open && active >= 0 ? 'page-option-' + active : undefined"
      maxlength="256"
      aria-label="Page path or slug"
      placeholder="Find page"
      autocomplete="off"
      spellcheck="false"
      @focus="open = true"
      @click="open = true"
      @input="open = true"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter.prevent="enter"
    />
    <button
      v-if="search"
      type="button"
      class="search-clear"
      aria-label="Clear page search"
      @mousedown.prevent
      @click="clearSearch"
    >
      <XIcon :size="17" aria-hidden="true" />
    </button>
    <kbd v-else-if="!open">/</kbd>
    <div v-if="open" class="suggestions">
      <div class="status" role="status">
        <template v-if="!query">
          <span><HistoryIcon :size="14" />Recently viewed</span>
          <button
            v-if="recent.length || (storageError && account)"
            @click="
              input?.focus();
              save(null);
            "
            type="button"
          >
            Clear history
          </button>
        </template>
        <template v-else>{{
          busy ? 'Searching…' : error || (results.length ? 'Matching pages · All dates' : 'No matching pages.')
        }}</template>
      </div>
      <p v-if="!query && storageError" role="alert">{{ storageError }}</p>
      <p v-else-if="!query && !recent.length">Search paths or slugs across all dates.</p>
      <div id="page-options" role="listbox" aria-label="Pages" :aria-busy="busy">
        <div
          v-for="(page, index) in visible"
          :id="'page-option-' + index"
          :key="page.slug"
          class="match"
          role="option"
          :aria-selected="active === index"
          @mousemove="active = index"
          @mousedown.prevent
          @click="choose(page)"
        >
          {{ page.path }}<small v-if="page.path.replace(/^\/+|\/+$/g, '') !== page.slug">{{ page.slug }}</small>
        </div>
      </div>
      <footer v-if="query && (offset || more)">
        <button class="btn" type="button" :disabled="!offset || busy" @click="paginate(-1)">Previous</button>
        <button class="btn" type="button" :disabled="!more || busy" @click="paginate(1)">Next</button>
      </footer>
    </div>
  </div>
</template>
<style scoped>
.finder {
  position: relative;
  width: 184px;
  min-width: 0;
  transition: width 160ms ease;
}
.finder.expanded {
  width: min(410px, 100%);
}
.finder > svg,
kbd {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
}
.finder > svg {
  left: 10px;
}
input {
  width: 100%;
  height: var(--toolbar-height);
  scroll-margin-top: 140px;
  background: white;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  padding: 0 10px 0 32px;
  font-size: 13px;
  color: var(--ink);
}
input:not(:placeholder-shown) {
  padding-right: 31px;
}
@media (pointer: coarse) {
  input:not(:placeholder-shown) {
    padding-right: 48px;
  }
}
.search-clear {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
}
input::placeholder {
  color: var(--muted);
}
input:focus {
  border-color: var(--accent);
  outline: 3px solid rgb(88 86 170 / 12%);
  outline-offset: 0;
}
kbd {
  right: 8px;
  font: inherit;
  line-height: 17px;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--subtle);
}
.suggestions {
  position: absolute;
  z-index: 15;
  right: 0;
  top: calc(100% + 6px);
  width: 100%;
  background: white;
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow:
    0 8px 28px rgb(19 34 56 / 14%),
    var(--shadow);
  padding: 6px;
  overflow-wrap: anywhere;
}
[role='listbox'] {
  max-height: min(40dvh, 330px);
  overflow-y: auto;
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
p {
  padding: 6px 7px;
}
footer {
  padding: 6px 4px 2px;
  border-top: 1px solid var(--line);
}
.status button,
.match {
  cursor: pointer;
}
.status button {
  color: var(--accent-dark);
  font-weight: 550;
  border-radius: 4px;
  padding: 3px 6px;
}
.status button:hover {
  background: var(--accent-wash);
}
.match {
  padding: 8px;
  border-radius: 5px;
  font-size: 13px;
  color: var(--ink);
}
.match[aria-selected='true'] {
  background: var(--accent-wash);
  color: var(--accent-dark);
}
small {
  display: block;
}
@media (max-width: 960px) {
  .finder,
  .finder.expanded {
    flex: 1;
  }
  .suggestions {
    left: 0;
    width: min(440px, calc(100vw - 32px));
  }
}
@media (max-width: 440px) {
  kbd {
    display: none;
  }
}
</style>
