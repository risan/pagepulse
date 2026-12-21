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
import { Check, Code2, Copy, X } from 'lucide-vue-next';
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
        <Code2 :size="16" aria-hidden="true" />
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
              <X :size="16" aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <section class="site-example" aria-labelledby="install-example-heading">
          <div class="site-example-heading">
            <h3 id="install-example-heading">Install tag</h3>
            <button class="btn site-copy-button" type="button" @click="copyExample('install', installCode)">
              <Check v-if="copied === 'install'" :size="14" aria-hidden="true" />
              <Copy v-else :size="14" aria-hidden="true" />
              {{ copied === 'install' ? 'Copied' : 'Copy' }}
            </button>
          </div>
          <CodeExample :code="installCode" language="xml" label="Tracker install tag" />
        </section>

        <section class="site-example" aria-labelledby="likes-example-heading">
          <div class="site-example-heading">
            <h3 id="likes-example-heading">Page views and likes</h3>
            <button class="btn site-copy-button" type="button" @click="copyExample('likes', likesCode)">
              <Check v-if="copied === 'likes'" :size="14" aria-hidden="true" />
              <Copy v-else :size="14" aria-hidden="true" />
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
  display: inline-flex;
  width: 2rem;
  height: 2rem;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid #dbe3ec;
  border-radius: 0.5rem;
  background: #fff;
  color: #475569;
  cursor: pointer;
}

.site-icon-button:hover {
  border-color: #bfdbfe;
  background: #eff6ff;
  color: #1d4ed8;
}

.site-icon-button:focus-visible,
.site-copy-button:focus-visible {
  outline: 2px solid #2563eb;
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
  position: fixed;
  z-index: 51;
  top: 50%;
  left: 50%;
  display: grid;
  width: min(44rem, calc(100vw - 2rem));
  max-height: min(88vh, 54rem);
  gap: 1.1rem;
  padding: 1.25rem;
  overflow: auto;
  transform: translate(-50%, -50%);
  border: 1px solid #dbe3ec;
  border-radius: 0.9rem;
  background: #fff;
  box-shadow: 0 24px 60px rgb(15 23 42 / 24%);
}

.site-dialog-heading,
.site-example-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.8rem;
}

.site-dialog-title {
  margin: 0;
  color: #0f172a;
  font-size: 1.1rem;
  font-weight: 700;
}

.site-dialog-description {
  display: block;
  margin-top: 0.3rem;
  color: #64748b;
  font-size: 0.82rem;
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
  color: #334155;
  font-size: 0.86rem;
  font-weight: 650;
}

.site-copy-button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.55rem;
  font-size: 0.75rem;
}

.site-copy-error {
  margin: 0;
  color: #b91c1c;
  font-size: 0.78rem;
}

@media (max-width: 520px) {
  .site-dialog-content {
    width: calc(100vw - 1rem);
    max-height: 92vh;
    padding: 0.9rem;
  }
}
</style>
