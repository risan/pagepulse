<script setup lang="ts">
import { TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent, TooltipArrow } from 'reka-ui';

defineProps<{ text?: string; delay?: number; toggleOnClick?: boolean; inline?: boolean }>();
const open = defineModel<boolean>('open');
</script>

<template>
  <TooltipRoot v-if="text" v-model:open="open" :disable-closing-trigger="toggleOnClick" :delay-duration="delay">
    <TooltipTrigger as-child><slot /></TooltipTrigger>
    <TooltipPortal :disabled="inline">
      <TooltipContent class="tip" side="top" :side-offset="4" :collision-padding="8" hide-when-detached>
        {{ text }}
        <TooltipArrow class="tip-arrow" :width="14" :height="7" />
      </TooltipContent>
    </TooltipPortal>
  </TooltipRoot>
  <slot v-else />
</template>

<style>
.tip {
  z-index: 80;
  max-width: min(255px, calc(100vw - 20px));
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
  color: var(--ink);
  font-size: 12px;
  line-height: 1.45;
  text-align: center;
  text-wrap: balance;
  box-shadow: 0 3px 9px rgb(19 34 56 / 10%);
  pointer-events: none;
}
.tip-arrow {
  fill: var(--panel);
  filter: drop-shadow(0 1px 0 var(--line));
  transform: translateY(-1px);
}
</style>
