<script setup lang="ts">
import { computed } from 'vue';
import { highlightCode } from './code-highlight';

const props = defineProps<{
  code: string;
  language: 'javascript' | 'xml';
  label: string;
}>();

const tokens = computed(() => highlightCode(props.code, props.language));
</script>

<template>
  <pre
    class="site-code"
    :aria-label="label"
  ><code><template v-for="(token, index) in tokens" :key="index"><span v-if="token.className" :class="token.className">{{ token.text }}</span><template v-else>{{ token.text }}</template></template></code></pre>
</template>

<style scoped>
.site-code {
  max-height: 18rem;
  margin: 0;
  padding: 0.9rem 1rem;
  overflow: auto;
  border: 1px solid #dbe3ec;
  border-radius: 0.55rem;
  background: #f8fafc;
  color: #334155;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 0.76rem;
  line-height: 1.65;
  tab-size: 2;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.hljs-tag,
.hljs-name,
.hljs-selector-tag {
  color: #0f766e;
}

.hljs-attr,
.hljs-attribute,
.hljs-property {
  color: #7c3aed;
}

.hljs-string,
.hljs-template-variable {
  color: #b45309;
}

.hljs-keyword,
.hljs-literal,
.hljs-built_in {
  color: #2563eb;
  font-weight: 600;
}

.hljs-comment {
  color: #64748b;
  font-style: italic;
}

.hljs-number,
.hljs-params {
  color: #be185d;
}
</style>
