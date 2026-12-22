<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { BookmarkIcon, Trash2Icon } from '@lucide/vue';
import ReportDialog from './ReportDialog.vue';
import { parseSavedFilters, pickFilters, storageKey, type Filters, type SavedFilter } from '../saved-filters';

const props = defineProps<{ site: string; account: string | null; describe: (filters: Filters) => string }>();
const emit = defineEmits<{ apply: [filters: Filters] }>();
const route = useRoute();
const key = storageKey(props.site, props.account);
const active = computed(() => pickFilters(route.query));
const open = ref(false);
const entries = ref<SavedFilter[]>([]);
const name = ref('');
const removing = ref('');
const error = ref('');
const available = ref(true);
let snapshot: string | null = null;

function show() {
  name.value = '';
  removing.value = '';
  error.value = '';
  open.value = true;
  if (!key) {
    available.value = false;
    error.value = 'Saved filters require an account with an email address.';
    return;
  }

  try {
    snapshot = localStorage.getItem(key);
    entries.value = parseSavedFilters(snapshot);
    available.value = true;
  } catch {
    available.value = false;
    entries.value = [];
    error.value = 'Saved filters could not be read. Check browser storage settings.';
  }
}

function store(next: SavedFilter[]) {
  if (!key) {
    return;
  }

  try {
    if (localStorage.getItem(key) !== snapshot) {
      show();
      if (available.value) {
        error.value = 'Saved filters changed in another tab. Check the updated list and try again.';
      }

      return;
    }

    if (new Set(next.map((entry) => entry.name.toLowerCase())).size !== next.length) {
      error.value = 'That name is already in use. Choose another name.';
      return;
    }

    const updated = JSON.stringify(next);
    localStorage.setItem(key, updated);
    snapshot = updated;
    entries.value = next;
    error.value = '';
    name.value = '';
    removing.value = '';
  } catch {
    error.value = 'Could not save these filters. Check available browser storage.';
  }
}

function save() {
  const label = name.value.trim();
  if (!label || !Object.keys(active.value).length) {
    return;
  }

  store([{ name: label, filters: active.value }, ...entries.value]);
}
</script>

<template>
  <button
    class="btn report-action"
    type="button"
    title="Saved filters"
    aria-label="Saved filters"
    aria-haspopup="dialog"
    @click="show"
  >
    <BookmarkIcon :size="14" aria-hidden="true" /><span>Saved filters</span>
  </button>
  <ReportDialog
    v-if="open"
    title="Saved filters"
    description="Saved in this browser for this site. Applying a set keeps the current dates."
    @close="open = false"
  >
    <form v-if="available && Object.keys(active).length" @submit.prevent="save">
      <label
        >Save active filters<input
          v-model="name"
          maxlength="60"
          required
          placeholder="e.g. Mobile search"
          autocomplete="off"
      /></label>
      <button type="submit" class="btn btn-primary" :disabled="!name.trim()">Save</button>
      <p>{{ describe(active) }}</p>
    </form>
    <p v-else-if="available">Apply a filter from a report row to save it here.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <ul v-if="entries.length">
      <li v-for="entry in entries" :key="entry.name">
        <button
          class="apply"
          type="button"
          @click="
            emit('apply', entry.filters);
            open = false;
          "
        >
          <strong>{{ entry.name }}</strong>
          <span>{{ describe(entry.filters) }}</span>
        </button>
        <template v-if="removing === entry.name">
          <button type="button" class="btn" @click="removing = ''">Cancel</button>
          <button type="button" class="btn remove" @click="store(entries.filter((item) => item.name !== entry.name))">
            Remove
          </button>
        </template>
        <button
          v-else
          type="button"
          class="dialog-close"
          :aria-label="'Remove ' + entry.name"
          @click="removing = entry.name"
        >
          <Trash2Icon :size="15" />
        </button>
      </li>
    </ul>
  </ReportDialog>
</template>

<style scoped>
form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: end;
}
p,
.apply span {
  font-size: 12px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
form p {
  grid-column: 1/-1;
}
ul,
[role='alert'] {
  margin-top: 12px;
}
li {
  display: flex;
  align-items: center;
  gap: 6px;
  border-top: 1px solid var(--line);
  padding-block: 8px;
}
.apply {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 3px;
  cursor: pointer;
  text-align: left;
  overflow-wrap: anywhere;
  padding-block: 4px;
}
.apply:hover strong {
  color: var(--accent);
}
.remove {
  color: var(--red);
}
</style>
