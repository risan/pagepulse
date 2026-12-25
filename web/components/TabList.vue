<script setup lang="ts" generic="T extends string">
import { nextTick } from 'vue';

const props = defineProps<{
  /** Starts the ID of each tab, so that its panel can name it. */
  id: string;
  panel: string;
  label: string;
  tabs: { key: T; label: string; short?: string }[];
}>();
const selected = defineModel<T>({ required: true });

function onKeydown(event: KeyboardEvent): void {
  const last = props.tabs.length - 1;
  const current = props.tabs.findIndex((tab) => tab.key === selected.value);
  let next: number;
  if (event.key === 'ArrowRight') {
    next = current === last ? 0 : current + 1;
  } else if (event.key === 'ArrowLeft') {
    next = current === 0 ? last : current - 1;
  } else if (event.key === 'Home') {
    next = 0;
  } else if (event.key === 'End') {
    next = last;
  } else {
    return;
  }

  event.preventDefault();
  const { key } = props.tabs[next];
  selected.value = key;
  void nextTick(() => document.getElementById(`${props.id}-${key}`)?.focus());
}
</script>

<template>
  <div class="tabs" role="tablist" :aria-label="label" @keydown="onKeydown">
    <button
      v-for="tab in tabs"
      :id="`${id}-${tab.key}`"
      :key="tab.key"
      class="tab"
      type="button"
      role="tab"
      :aria-controls="panel"
      :aria-selected="selected === tab.key"
      :tabindex="selected === tab.key ? 0 : -1"
      @click="selected = tab.key"
    >
      <template v-if="tab.short">
        <span class="tab-label">{{ tab.label }}</span>
        <span class="tab-label-short">{{ tab.short }}</span>
      </template>
      <template v-else>{{ tab.label }}</template>
    </button>
  </div>
</template>

<style scoped>
.tab-label-short {
  display: none;
}

@container (width < 420px) {
  .tab {
    padding-inline: 4px;
    font-size: 12px;
  }

  .tab-label {
    display: none;
  }

  .tab-label-short {
    display: inline;
  }
}

@container (width < 350px) {
  .tab {
    padding-inline: 2px;
    font-size: 11px;
  }
}
</style>
