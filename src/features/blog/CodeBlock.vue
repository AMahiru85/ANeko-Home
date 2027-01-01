<script lang="ts">
let highlighter: Promise<ReturnType<typeof import('lowlight').createLowlight>> | undefined;

function loadHighlighter() {
  return highlighter ??= import('lowlight').then(({ common, createLowlight }) => createLowlight(common));
}
</script>

<script setup lang="ts">
import { Check, Copy, CopyX } from '@lucide/vue';
import type { RootContent } from 'hast';
import { h, onMounted, onScopeDispose, ref, shallowRef, type VNodeChild } from 'vue';
import { translator } from '../../lib/i18n';
import type { Locale } from '../../navigation/paths';

const { code, lang, title, locale } = defineProps<{ code: string; lang: string; title: string; locale: Locale }>();
const t = translator(() => locale);
const tokens = shallowRef<RootContent[]>();
const message = ref('复制代码');
let timer: ReturnType<typeof setTimeout>;

onMounted(async () => {
  if (!lang || code.length > 30000) return;
  try {
    const light = await loadHighlighter();
    const language = lang.toLowerCase();
    if (light.registered(language)) tokens.value = light.highlight(language, code).children;
  } catch { /* Leave the original code visible if highlighting isn't available. */ }
});
onScopeDispose(() => clearTimeout(timer));

function token(node: RootContent): VNodeChild {
  if (node.type === 'text') return node.value;
  if (node.type === 'element') return h('span', { class: node.properties.className }, node.children.map(token));
}
const Source = () => tokens.value?.map(token) ?? code;

async function copy() {
  try {
    await navigator.clipboard.writeText(code);
    message.value = '已复制';
  } catch { message.value = '复制失败，请手动复制'; }
  clearTimeout(timer);
  timer = setTimeout(() => { message.value = '复制代码'; }, 2200);
}
</script>

<template>
  <div class="code-block">
    <div class="code-bar">
      <span>{{ title || lang || t('代码') }}</span>
      <span v-if="title && lang">{{ lang }}</span>
      <button type="button" :title="t(message)" :aria-label="t(message)" @click="copy">
        <component :is="message === '已复制' ? Check : message === '复制代码' ? Copy : CopyX" :size="16" />
      </button>
      <span class="sr-only" role="status">{{ message === '复制代码' ? '' : t(message) }}</span>
    </div>
    <pre tabindex="0"><code><Source /></code></pre>
  </div>
</template>

<style scoped>
.code-block { background: var(--hover); border-radius: 17px; overflow: hidden; }
.code-bar { display: flex; gap: 12px; align-items: center; padding: 4px 8px 4px 18px; border-bottom: var(--divider); color: var(--secondary); font-size: 13px; }
.code-bar span:first-child { margin-right: auto; }
button {
  border: none; background: none; padding: 0; cursor: pointer; flex: none; display: grid; place-items: center;
  width: 34px; height: 34px; border-radius: 10px; transition: background-color .18s;
}
button:hover { background: var(--selection); }
pre { margin: 0; overflow-x: auto; padding: 16px 18px; tab-size: 2; scrollbar-width: thin; line-height: 1.75; color: var(--text); }
pre:focus-visible { outline: 1px solid var(--secondary); outline-offset: -3px; }
code :deep(:is(.hljs-keyword, .hljs-tag, .hljs-selector-tag, .hljs-meta)) { color: #86527b; }
code :deep(:is(.hljs-number, .hljs-title, .hljs-literal, .hljs-attr)) { color: #46688b; }
code :deep(:is(.hljs-string, .hljs-regexp, .hljs-addition)) { color: #3f745e; }
code :deep(:is(.hljs-built_in, .hljs-variable, .hljs-deletion, .hljs-type)) { color: #925847; }
code :deep(.hljs-comment) { color: #747474; }
</style>
