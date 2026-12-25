<script setup lang="ts">
import { formatDay } from '../format';
import { ref, shallowRef, watch } from 'vue';
import { NotebookPenIcon, PencilIcon, Trash2Icon } from '@lucide/vue';
import type { Note, SaveList } from '../local-reports';
import ReportDialog from './ReportDialog.vue';
import Tip from './Tip.vue';

const props = defineProps<{ items: Note[]; error: string; save: SaveList<Note>; day: string }>();
const open = ref(false);
const date = ref('');
const text = ref('');
const editing = shallowRef<Note | null>(null);
const removing = shallowRef<Note | null>(null);
const warning = ref('');
const busy = ref(false);

function conflict() {
  editing.value = null;
  removing.value = null;
  warning.value = 'Your notes changed in another tab. Select a note again or adjust your draft to add it separately.';
}

function edit(note: Note | null) {
  editing.value = note;
  removing.value = null;
  date.value = note?.date ?? props.day;
  text.value = note?.text ?? '';
  warning.value = '';
}

function show() {
  edit(null);
  open.value = true;
}

async function update(target: Note | null, replacement?: Note) {
  if (busy.value) {
    return;
  }

  busy.value = true;
  const saved = await props.save((current) => {
    if (target && !current.includes(target)) {
      return null;
    }

    const next = current.filter((item) => item !== target);
    if (replacement) {
      next.unshift(replacement);
      next.sort((a, b) => b.date.localeCompare(a.date));
    }

    return next;
  });
  busy.value = false;
  if (saved) {
    edit(null);
  } else if (!props.error) {
    conflict();
  }
}

function submit() {
  if (!text.value.trim() || warning.value) {
    return;
  }

  const note = { date: date.value, text: text.value.trim() };
  void update(editing.value, note);
}

watch(
  () => props.items,
  () => {
    if (
      open.value &&
      !busy.value &&
      ((editing.value && !props.items.includes(editing.value)) ||
        (removing.value && !props.items.includes(removing.value)))
    ) {
      conflict();
    }
  },
);
</script>

<template>
  <Tip text="Chart notes"
    ><button class="tool-button" type="button" aria-label="Chart notes" aria-haspopup="dialog" @click="show">
      <NotebookPenIcon :size="16" /></button
  ></Tip>
  <ReportDialog
    v-if="open"
    title="Chart notes"
    description="Mark a launch, article or other event. Notes are saved in this browser for this site and account."
    @close="open = false"
  >
    <p v-if="error" role="alert">{{ error }}</p>
    <form @submit.prevent="submit">
      <label
        >Date<input :disabled="busy" type="date" v-model="date" required min="1970-01-01" max="9999-12-31"
      /></label>
      <label
        >Note<input
          v-model="text"
          :disabled="busy"
          required
          maxlength="120"
          placeholder="Published a new article"
          autocomplete="off"
          @input="warning = ''"
      /></label>
      <p v-if="warning" role="alert">{{ warning }}</p>
      <footer>
        <button v-if="editing" class="btn" type="button" @click="edit(null)">Cancel</button>
        <button class="btn btn-primary" :disabled="busy || !text.trim() || !!warning">
          {{ editing ? 'Save changes' : 'Add note' }}
        </button>
      </footer>
    </form>
    <ul :inert="busy">
      <li v-for="(note, index) in items" :key="index">
        <div><time :datetime="note.date">{{ formatDay(note.date) }}</time>{{ note.text }}</div>
        <template v-if="removing === note">
          <button class="btn" type="button" @click="removing = null">Cancel</button>
          <button class="btn" type="button" @click="update(note)">Remove</button>
        </template>
        <template v-else>
          <button type="button" class="tool-button" :aria-label="'Edit ' + note.text" @click="edit(note)">
            <PencilIcon :size="14" />
          </button>
          <button type="button" class="tool-button" :aria-label="'Remove ' + note.text" @click="removing = note">
            <Trash2Icon :size="14" />
          </button>
        </template>
      </li>
    </ul>
  </ReportDialog>
</template>
<style scoped>
form {
  display: grid;
  gap: 12px;
  margin-bottom: 14px;
}
li,
footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}
li {
  padding-block: 8px;
  border-top: 1px solid var(--line);
}
li div {
  flex: 1;
  overflow-wrap: anywhere;
}
time {
  display: block;
  color: var(--muted);
  font-size: 12px;
}
</style>
