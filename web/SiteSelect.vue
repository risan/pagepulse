<script setup lang="ts">
import { computed } from 'vue';
import { CheckIcon, ChevronDownIcon } from '@lucide/vue';
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectViewport,
} from 'reka-ui';
import { ALL_SITES } from '../src/all-sites';
import type { Site } from '../src/types';

const props = defineProps<{
  sites: Site[];
  modelValue: string | null;
}>();

const emit = defineEmits<{
  select: [siteId: string];
}>();

// One report over all of them makes sense only with two or more.
const options = computed(() => [
  ...(props.sites.length > 1 ? [{ id: ALL_SITES, name: 'All projects', domain: `${props.sites.length} sites` }] : []),
  ...props.sites,
]);
const selectedSite = computed(() => options.value.find((site) => site.id === props.modelValue) ?? null);

function updateSite(siteId: string | undefined) {
  if (siteId) {
    emit('select', siteId);
  }
}

function siteName(site: Pick<Site, 'name' | 'domain'>): string {
  return site.name || site.domain;
}
</script>

<template>
  <SelectRoot :model-value="modelValue ?? undefined" @update:model-value="updateSite">
    <SelectTrigger class="site-select-trigger" aria-label="Choose a site">
      <span class="site-select-trigger-copy">
        <span class="site-select-name">{{ selectedSite ? siteName(selectedSite) : 'Choose a site' }}</span>
        <span v-if="selectedSite?.name && selectedSite.name !== selectedSite.domain" class="site-select-domain">{{
          selectedSite.domain
        }}</span>
      </span>
      <SelectIcon class="site-select-chevron">
        <ChevronDownIcon class="icon-16" aria-hidden="true" />
      </SelectIcon>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent class="site-select-content" position="popper" :side-offset="6" align="start">
        <SelectViewport class="site-select-viewport">
          <SelectItem v-for="site in options" :key="site.id" :value="site.id" class="site-select-item">
            <SelectItemText as="div" class="site-select-item-copy">
              <span class="site-select-item-name">{{ siteName(site) }}</span>
              <span class="site-select-item-domain">{{ site.domain }}</span>
            </SelectItemText>
            <SelectItemIndicator class="site-select-check">
              <CheckIcon class="icon-16" aria-hidden="true" />
            </SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
