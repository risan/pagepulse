<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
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
import Tip from './Tip.vue';
import { normalizeDomain } from '../../src/utils';
import { PlusIcon, CheckIcon, CodeXmlIcon, CopyIcon, XIcon } from '@lucide/vue';
import type { Site } from '../../src/types';
import CodeExample from './CodeExample.vue';

const props = defineProps<{ site?: Site }>();
const emit = defineEmits<{ added: [site: Site] }>();
const createdSite = ref<Site>();
const site = computed(() => props.site ?? createdSite.value);
const domain = ref('');
const name = ref('');
const submitting = ref(false);
const errorMessage = ref('');
const copyButton = ref<HTMLButtonElement>();
const installId = computed(() => site.value?.id ?? normalizeDomain(domain.value));

const open = ref(false);
const copied = ref<'install' | 'likes' | null>(null);
const copyError = ref<string | null>(null);

const installCode = computed(
  () =>
    '<script defer src="' +
    window.location.origin +
    '/script.js" data-site="' +
    (installId.value ?? 'example.com') +
    '"></' +
    'script>',
);
const likesCode = `document.addEventListener("cf-analytics:pageview", (event) => {
  if (event.detail) {
    console.log(event.detail.views, event.detail.likes);
  }
});

function onLike() {
  return cfAnalytics.like(1);
}`;

function setOpen(value: boolean) {
  if (submitting.value) {
    return;
  }

  if (value) {
    domain.value = '';
    name.value = '';
    createdSite.value = undefined;
    errorMessage.value = '';
    copied.value = null;
    copyError.value = null;
  }

  open.value = value;
}

watch(installId, () => {
  copied.value = null;
  copyError.value = null;
});

async function addSite(): Promise<void> {
  if (submitting.value) {
    return;
  }

  submitting.value = true;
  errorMessage.value = '';

  try {
    const response = await fetch('/dashboard/api/sites', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ domain: domain.value, name: name.value }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; site?: Site } | null;

    if (response.status === 403) {
      throw new Error('Your Access session expired. Reload the page to sign in again.');
    }

    if (!response.ok || !body?.site) {
      throw new Error(body?.error ?? `Something went wrong (error ${response.status}). Reload the page to try again.`);
    }

    createdSite.value = body.site;
    emit('added', body.site);
    await nextTick();
    copyButton.value?.focus();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not add this site. Try again.';
  } finally {
    submitting.value = false;
  }
}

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
  <DialogRoot :open="open" @update:open="setOpen">
    <DialogTrigger v-if="!props.site" as-child>
      <button type="button" class="btn btn-primary sites-add-button">
        <PlusIcon class="size-[17px]" aria-hidden="true" /> Add site
      </button>
    </DialogTrigger>
    <Tip v-else text="Installation code">
      <DialogTrigger as-child>
        <button
          class="site-icon-button"
          type="button"
          :aria-label="`Installation and likes examples for ${props.site.name || props.site.domain}`"
        >
          <CodeXmlIcon class="size-[17px] shrink-0" aria-hidden="true" />
        </button>
      </DialogTrigger>
    </Tip>
    <DialogPortal>
      <DialogOverlay class="site-dialog-overlay" />
      <DialogContent class="site-dialog-content">
        <div class="site-dialog-heading">
          <div>
            <DialogTitle class="site-dialog-title">{{
              site ? `Install ${site.name || site.domain}` : 'Add site'
            }}</DialogTitle>
            <DialogDescription class="site-dialog-description">
              <span v-if="createdSite" role="status">Site added. </span>
              {{
                site
                  ? 'Paste the install tag into your site’s <head>. The page view and like counters are optional.'
                  : 'Register a domain to start collecting page views.'
              }}
            </DialogDescription>
          </div>
          <DialogClose as-child>
            <button class="site-icon-button" type="button" :disabled="submitting" aria-label="Close dialog">
              <XIcon class="size-[17px] shrink-0" aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <form v-if="!site" class="sites-form" @submit.prevent="addSite">
          <label class="sites-field">
            <span>Domain</span>
            <input
              v-model.trim="domain"
              type="text"
              name="domain"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              placeholder="example.com"
              required
            />
          </label>
          <label class="sites-field">
            <span>Name <span class="muted">(optional)</span></span>
            <input
              v-model.trim="name"
              type="text"
              name="name"
              maxlength="64"
              autocomplete="off"
              placeholder="My blog"
            />
          </label>
          <p class="muted sites-help">Page views are accepted only from the registered domain, with or without www.</p>
          <p v-if="errorMessage" class="sites-message is-error" role="alert">{{ errorMessage }}</p>
          <button class="btn btn-primary sites-add-button" type="submit" :disabled="submitting">
            <PlusIcon class="size-[17px] shrink-0" aria-hidden="true" />
            {{ submitting ? 'Adding…' : 'Add site' }}
          </button>
        </form>
        <section class="site-example" aria-labelledby="install-example-heading">
          <div class="site-example-heading">
            <h3 id="install-example-heading">{{ site ? 'Install tag' : 'Install tag preview' }}</h3>
            <button
              ref="copyButton"
              class="btn site-copy-button"
              type="button"
              :disabled="!installId"
              @click="copyExample('install', installCode)"
            >
              <CheckIcon v-if="copied === 'install'" class="size-[14px] shrink-0" aria-hidden="true" />
              <CopyIcon v-else class="size-[14px] shrink-0" aria-hidden="true" />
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
              <CopyIcon v-else class="size-[14px] shrink-0" aria-hidden="true" />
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
.sites-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.6rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--line);
}

.sites-field {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
  color: var(--ink);
  font-size: 0.75rem;
  font-weight: 600;
}

.sites-field input {
  width: 100%;
  min-height: 2.25rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  outline: 0;
  background: #fff;
  color: var(--ink);
  font: inherit;
  font-weight: 400;
}

.sites-field input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-wash);
}

.sites-add-button {
  justify-self: end;
  display: inline-flex;
  min-height: 2.25rem;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  padding: 0.4rem 0.65rem;
  border-color: var(--accent);
  border-radius: 6px;
  background: var(--accent);
  color: #fff;
  white-space: nowrap;
}

.sites-add-button:hover:not(:disabled) {
  border-color: var(--accent-dark);
  background: var(--accent-dark);
  color: #fff;
}

.sites-add-button:disabled {
  opacity: 0.6;
  cursor: progress;
}

.sites-message,
.sites-help {
  margin: 0;
  font-size: 0.75rem;
}

.sites-message.is-error {
  color: #b91c1c;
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
  grid-template-columns: minmax(0, 1fr);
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
  overflow-wrap: anywhere;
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
  grid-template-columns: minmax(0, 1fr);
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
  }
}
</style>
