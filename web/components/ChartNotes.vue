<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue';
import { NotebookPenIcon, PencilIcon, Trash2Icon } from '@lucide/vue';
import type { Note } from '../local-reports';
import ReportDialog from './ReportDialog.vue';
import Tip from './Tip.vue';

const props = defineProps<{ items: Note[]; error: string; save: (items: Note[]) => boolean; day: string }>();
const open = ref(false);
const date = ref('');
const text = ref('');
const editing = shallowRef<Note | null>(null);
const removing = shallowRef<Note | null>(null);
const warning = ref('');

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

function update(next: Note[]) {
  if (props.save(next)) {
    edit(null);
  }
}

function submit() {
  if (!text.value.trim() || warning.value) {
    return;
  }

  const note = { date: date.value, text: text.value.trim() };
  update([note, ...props.items.filter((item) => item !== editing.value)].sort((a, b) => b.date.localeCompare(a.date)));
}

watch(
  () => props.items,
  () => {
    if (
      open.value &&
      ((editing.value && !props.items.includes(editing.value)) ||
        (removing.value && !props.items.includes(removing.value)))
    ) {
      edit(null);
      warning.value = 'Your notes changed. Select a note again or start a new one.';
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
    <form v-else @submit.prevent="submit">
      <label>Date<input type="date" v-model="date" required min="1970-01-01" max="9999-12-31" /></label>
      <label
        >Note<input
          v-model="text"
          required
          maxlength="120"
          placeholder="Published a new article"
          autocomplete="off"
          @input="warning = ''"
      /></label>
      <p v-if="warning" role="alert">{{ warning }}</p>
      <footer>
        <button v-if="editing" class="btn" type="button" @click="edit(null)">Cancel</button>
        <button class="btn btn-primary" :disabled="!text.trim() || !!warning">
          {{ editing ? 'Save changes' : 'Add note' }}
        </button>
      </footer>
    </form>
    <ul>
      <li v-for="(note, index) in items" :key="index">
        <div><time>{{ note.date }}</time>{{ note.text }}</div>
        <template v-if="removing === note">
          <button class="btn" type="button" @click="removing = null">Cancel</button>
          <button class="btn" type="button" @click="update(items.filter((item) => item !== note))">Remove</button>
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
