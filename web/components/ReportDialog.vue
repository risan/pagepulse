<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue';
import { XIcon } from '@lucide/vue';

defineProps<{ title: string; description?: string }>();
defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
const titleId = useId();
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="titleId" @close="$emit('close')" @click.self="dialog?.close()">
    <header>
      <div>
        <h2 :id="titleId" class="section-title">{{ title }}</h2>
        <p v-if="description">{{ description }}</p>
      </div>
      <button type="button" class="dialog-close" aria-label="Close" @click="dialog?.close()">
        <XIcon :size="17" aria-hidden="true" />
      </button>
    </header>
    <div class="body"><slot /></div>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(460px, 100% - 24px);
  max-width: none;
  max-height: calc(100dvh - 32px);
  margin: auto;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--ink);
  font-size: 13px;
  background: var(--panel);
  box-shadow: 0 18px 72px #0c1c3733;
}
dialog[open] {
  display: flex;
  flex-direction: column;
}
dialog::backdrop {
  background: rgb(23 32 51 / 42%);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  background: var(--canvas);
  border-bottom: 1px solid var(--line);
}
header p {
  font-size: 12px;
  color: var(--muted);
  margin-top: 3px;
}
.body {
  padding: 16px;
  overflow: auto;
  overscroll-behavior: contain;
}
.body :deep(input) {
  min-width: 0;
  width: 100%;
  padding: 8px 10px;
  min-height: 36px;
  border-radius: 6px;
  border: 1px solid var(--line-strong);
  background: var(--panel);
  color: var(--ink);
  font-size: 13px;
}
.body :deep(label) {
  display: grid;
  gap: 5px;
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
}
.body :deep([role='alert']) {
  color: var(--red);
  font-size: 12px;
}
</style>
