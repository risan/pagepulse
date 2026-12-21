<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DialogTrigger,
} from 'reka-ui';
import { CheckIcon, CodeBracketIcon, DocumentDuplicateIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import type { Site } from '../../src/types';
import CodeExample from './CodeExample.vue';

const props = defineProps<{ site: Site }>();

const open = ref(false);
const copied = ref<'install' | 'likes' | null>(null);
const copyError = ref<string | null>(null);

const installCode = computed(
  () => '<script defer src="' + window.location.origin + '/script.js" data-site="' + props.site.id + '"></' + 'script>',
);
const likesCode = `document.addEventListener("cf-analytics:pageview", (event) => {
  if (event.detail) {
    console.log(event.detail.views, event.detail.likes);
  }
});

function onLike() {
  return cfAnalytics.like(1);
}`;

async function copyExample(kind: 'install' | 'likes', code: string): Promise<void> {
  copyError.value = null;
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error('Clipboard access is unavailable. Select the code and copy it.');
    }

    await navigator.clipboard.writeText(code);
    copied.value = kind;
  } catch (error) {
    copyError.value = error instanceof Error ? error.message : 'Select the code and copy it.';
    copied.value = null;
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogTrigger as-child>
      <button
        class="site-icon-button"
        type="button"
        :aria-label="`Installation and likes examples for ${site.name || site.domain}`"
      >
        <CodeBracketIcon class="size-4 shrink-0" aria-hidden="true" />
      </button>
    </DialogTrigger>
    <DialogPortal>
      <DialogOverlay class="site-dialog-overlay" />
      <DialogContent class="site-dialog-content">
        <div class="site-dialog-heading">
          <div>
            <DialogTitle class="site-dialog-title">Install {{ site.name || site.domain }}</DialogTitle>
            <DialogDescription class="site-dialog-description">
              Add the tracker to your site and use the optional counters where you need them.
            </DialogDescription>
          </div>
          <DialogClose as-child>
            <button class="site-icon-button" type="button" aria-label="Close installation examples">
              <XMarkIcon class="size-4 shrink-0" aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <section class="site-example" aria-labelledby="install-example-heading">
          <div class="site-example-heading">
            <h3 id="install-example-heading">Install tag</h3>
            <button class="btn site-copy-button" type="button" @click="copyExample('install', installCode)">
              <CheckIcon v-if="copied === 'install'" class="size-[14px] shrink-0" aria-hidden="true" />
              <DocumentDuplicateIcon v-else class="size-[14px] shrink-0" aria-hidden="true" />
              {{ copied === 'install' ? 'Copied' : 'Copy' }}
            </button>
          </div>
          <CodeExample :code="installCode" language="xml" label="Tracker install tag" />
        </section>

        <section class="site-example" aria-labelledby="likes-example-heading">
          <div class="site-example-heading">
            <h3 id="likes-example-heading">Page views and likes</h3>
            <button class="btn site-copy-button" type="button" @click="copyExample('likes', likesCode)">
              <CheckIcon v-if="copied === 'likes'" class="size-[14px] shrink-0" aria-hidden="true" />
              <DocumentDuplicateIcon v-else class="size-[14px] shrink-0" aria-hidden="true" />
              {{ copied === 'likes' ? 'Copied' : 'Copy' }}
            </button>
          </div>
          <CodeExample :code="likesCode" language="javascript" label="Page views and likes example" />
        </section>

        <p v-if="copyError" class="site-copy-error" role="status">{{ copyError }}</p>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.site-icon-button {
  --install-accent: var(--accent);

  display: inline-flex;
  width: 2rem;
  height: 2rem;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  cursor: pointer;
}

.site-icon-button:hover {
  border-color: var(--install-accent);
  background: var(--accent-wash);
  color: var(--install-accent);
}

.site-icon-button:focus-visible,
.site-copy-button:focus-visible {
  outline: 2px solid var(--install-accent);
  outline-offset: 2px;
}

.site-dialog-overlay {
  position: fixed;
  z-index: 50;
  inset: 0;
  background: rgb(15 23 42 / 42%);
  backdrop-filter: blur(2px);
}

.site-dialog-content {
  --install-accent: var(--accent);

  position: fixed;
  z-index: 51;
  top: 50%;
  left: 50%;
  display: grid;
  width: min(44rem, calc(100vw - 2rem));
  max-height: min(88vh, 54rem);
  gap: 0.85rem;
  padding: 1rem;
  overflow: auto;
  transform: translate(-50%, -50%);
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(23 32 51 / 22%);
}

.site-dialog-heading {
  margin: -1rem -1rem 0;
  padding: 1rem;
  background: var(--canvas);
  border-bottom: 1px solid var(--line);
}
.site-dialog-heading,
.site-example-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.65rem;
}

.site-dialog-title {
  margin: 0;
  color: var(--ink);
  font-size: 1rem;
  font-weight: 700;
}

.site-dialog-description {
  display: block;
  margin-top: 0.3rem;
  color: var(--muted);
  font-size: 0.78rem;
  line-height: 1.5;
}

.site-example {
  display: grid;
  gap: 0.45rem;
}

.site-example-heading {
  align-items: center;
}

.site-example-heading h3 {
  margin: 0;
  color: var(--ink);
  font-size: 0.82rem;
  font-weight: 650;
}

.site-copy-button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.55rem;
  border-radius: 6px;
  font-size: 0.75rem;
}

.site-copy-button:hover {
  border-color: var(--install-accent);
  color: var(--install-accent);
}

.site-copy-error {
  margin: 0;
  color: #b42318;
  font-size: 0.78rem;
}

@media (max-width: 520px) {
  .site-dialog-content {
    width: calc(100vw - 1rem);
    max-height: 92vh;
    padding: 0.8rem;
  }
}
</style>
