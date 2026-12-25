<script setup lang="ts">
import Tip from './Tip.vue';
import { computed } from 'vue';
import { FunnelIcon, BanIcon } from '@lucide/vue';

type RowKind = 'page' | 'channel' | 'referrer' | 'device' | 'browser' | 'os' | 'country' | 'city';

const props = withDefaults(
  defineProps<{
    kind: RowKind;
    value: string;
    label?: string;
    channel?: string;
    filters: Record<string, string | null | undefined>;
  }>(),
  {
    label: undefined,
    channel: undefined,
  },
);

const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

const excludeKeyByKind: Record<RowKind, string> = {
  page: 'excludePage',
  channel: 'excludeChannel',
  referrer: 'excludeReferrer',
  device: 'excludeDevice',
  browser: 'excludeBrowser',
  os: 'excludeOs',
  country: 'excludeCountry',
  city: 'excludeCity',
};

const label = computed(() => props.label ?? props.value);
const itemType = computed(() => {
  const names: Record<RowKind, string> = {
    page: 'page',
    channel: 'channel',
    referrer: 'referrer',
    device: 'device',
    browser: 'browser',
    os: 'operating system',
    country: 'country',
    city: 'city',
  };

  return names[props.kind];
});

const referrerFilterValue = computed(() => `${props.channel ?? ''}:${props.value}`);

const includeSelected = computed(() => {
  if (props.kind === 'referrer') {
    return props.filters.channel === props.channel && props.filters.referrer === props.value;
  }

  return props.filters[props.kind] === props.value;
});

const excludeSelected = computed(() => {
  const selectedValue = props.kind === 'referrer' ? referrerFilterValue.value : props.value;
  return props.filters[excludeKeyByKind[props.kind]] === selectedValue;
});

const isActive = computed(() => includeSelected.value || excludeSelected.value);

function includeRow(): void {
  if (props.kind === 'referrer') {
    if (includeSelected.value) {
      emit('filter', {
        channel: null,
        referrer: null,
        excludeChannel: null,
        excludeReferrer: null,
      });
      return;
    }

    emit('filter', {
      channel: props.channel ?? null,
      referrer: props.value,
      excludeChannel: null,
      excludeReferrer: null,
    });
    return;
  }

  const isSameValue = includeSelected.value;
  const patch: Record<string, string | null> = {
    [props.kind]: isSameValue ? null : props.value,
    [excludeKeyByKind[props.kind]]: null,
  };

  if (props.kind === 'channel') {
    patch.referrer = null;
  }

  emit('filter', patch);
}

function excludeRow(): void {
  const key = excludeKeyByKind[props.kind];
  const isSameValue = excludeSelected.value;
  const patch: Record<string, string | null> = {
    [key]: isSameValue ? null : props.kind === 'referrer' ? referrerFilterValue.value : props.value,
    [props.kind]: null,
  };

  if (props.kind === 'channel') {
    patch.referrer = null;
  }

  emit('filter', patch);
}
</script>

<template>
  <span class="row-actions" :data-active="isActive">
    <Tip :text="includeSelected ? 'Clear filter' : 'Filter'">
      <button
        class="row-action row-action-include"
        type="button"
        :aria-label="`${includeSelected ? 'Clear filter for' : 'Filter by'} ${itemType} ${label}`"
        :aria-pressed="includeSelected"
        @click="includeRow"
      >
        <FunnelIcon class="size-[15px] shrink-0" aria-hidden="true" />
      </button>
    </Tip>
    <Tip :text="excludeSelected ? 'Include' : 'Exclude'">
      <button
        class="row-action row-action-exclude"
        type="button"
        :aria-label="`${excludeSelected ? 'Include' : 'Exclude'} ${itemType} ${label}`"
        :aria-pressed="excludeSelected"
        @click="excludeRow"
      >
        <BanIcon class="size-[15px] shrink-0" aria-hidden="true" />
      </button>
    </Tip>
  </span>
</template>

<style scoped>
.row-actions {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 3px;
  opacity: 0;
  transition: opacity 100ms ease;
}

.row-actions[data-active='true'] {
  opacity: 1;
}

.row-action {
  display: inline-grid;
  width: 1.75rem;
  height: 1.75rem;
  place-items: center;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--muted);
  cursor: pointer;
}

.row-action:hover,
.row-action:focus-visible {
  border-color: var(--line-strong);
  background: var(--panel);
  color: var(--ink);
}

.row-action-include[aria-pressed='true'] {
  background: var(--accent-wash);
  color: var(--accent);
}

.row-action-exclude[aria-pressed='true'] {
  background: #fff2f0;
  color: var(--red);
}

.row-action:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

@media (hover: none), (pointer: coarse) {
  .row-actions {
    opacity: 1;
  }
}
</style>
