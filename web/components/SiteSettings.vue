<script setup lang="ts">
import { ref } from 'vue';
import { api } from '../api';
import type { Site } from '../../src/types';
import ReportDialog from './ReportDialog.vue';

const props = defineProps<{ site: Site }>();
const emit = defineEmits<{ close: []; updated: [site: Site]; removed: [siteId: string] }>();
const name = ref(props.site.name);
const popular = ref(props.site.popular === 1);
const removing = ref(false);
const typedDomain = ref('');
const busy = ref(false);
const error = ref('');
const popularUrl = `${window.location.origin}/api/v1/popular?site=${encodeURIComponent(props.site.id)}`;

async function send<T>(method: string, body: object): Promise<T | null> {
  if (busy.value) {
    return null;
  }

  busy.value = true;
  error.value = '';
  try {
    return await api<T>('/dashboard/api/sites', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: props.site.id, ...body }),
    });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save this change. Try again.';
    return null;
  } finally {
    busy.value = false;
  }
}

async function save() {
  const result = await send<{ site: Site }>('PATCH', { name: name.value, popular: popular.value });
  if (result) {
    emit('updated', result.site);
    emit('close');
  }
}

async function remove() {
  if (await send('DELETE', { domain: typedDomain.value })) {
    emit('removed', props.site.id);
    emit('close');
  }
}
</script>

<template>
  <ReportDialog title="Site settings" :description="site.domain" @close="emit('close')">
    <form class="form" @submit.prevent="save">
      <label>Name <input v-model.trim="name" type="text" maxlength="64" autocomplete="off" required /></label>
      <label class="switch">
        <input v-model="popular" type="checkbox" />
        <span>
          Public list of popular pages
          <small>
            Anyone can then read this site’s page IDs with their views and likes, for example to show popular posts.
          </small>
        </span>
      </label>
      <a v-if="site.popular && popular" class="address" :href="popularUrl" target="_blank" rel="noopener noreferrer">{{
        popularUrl
      }}</a>
      <button class="btn btn-primary" type="submit" :disabled="busy">Save</button>
    </form>

    <button v-if="!removing" class="btn remove" type="button" @click="removing = true">Remove site…</button>
    <form v-else class="form danger" @submit.prevent="remove">
      <p>
        Pagepulse stops counting <strong>{{ site.domain }}</strong> and hides its reports. The data stays: adding the
        domain again brings everything back.
      </p>
      <label>
        Type {{ site.domain }} to confirm
        <input v-model.trim="typedDomain" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" />
      </label>
      <button class="btn remove" type="submit" :disabled="busy || typedDomain.toLowerCase() !== site.domain">
        Remove site
      </button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
  </ReportDialog>
</template>

<style scoped>
.form {
  display: grid;
  gap: 12px;
}
.form .btn {
  justify-self: end;
}
.form .switch {
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px;
}
.switch input {
  width: 15px;
  min-height: 0;
  height: 15px;
  margin-top: 2px;
  accent-color: var(--accent);
}
.switch small {
  display: block;
  margin-top: 2px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
}
.address {
  overflow-wrap: anywhere;
  color: var(--accent);
  font-size: 12px;
}
.remove {
  color: var(--red);
}
.remove:not(.form .remove) {
  margin-top: 4px;
}
.danger {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  font-size: 12px;
}
</style>
