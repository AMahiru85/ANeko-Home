<script setup lang="ts">
import { Check, ExternalLink, Share2 } from '@lucide/vue';
import { onScopeDispose, ref } from 'vue';
import { photoLink } from '../lib/gallery';
import { translate } from '../lib/language';
import type { Language } from '../lib/locale';

const props = defineProps<{ picture: { src: string; title: string }; language: Language }>();
const t = (label: string) => translate(label, props.language);
const copied = ref(false);
let timer: ReturnType<typeof setTimeout>;
onScopeDispose(() => clearTimeout(timer));

async function share() {
  const { src, title } = props.picture;
  const url = photoLink(src, location.href);
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    copied.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => { copied.value = false; }, 2000);
  } catch {
    window.prompt(t('请手动复制链接'), url);
  }
}
</script>

<template>
  <a class="tool" :href="picture.src" target="_blank" rel="noopener noreferrer" data-astro-prefetch="false"
    :title="t('查看原图')" :aria-label="t('查看原图')"><ExternalLink :size="19" /></a>
  <div class="share">
    <button class="tool" :title="t('分享')" :aria-label="t('分享')" @click="share">
      <Check v-if="copied" :size="19" />
      <Share2 v-else :size="19" />
    </button>
    <span role="status">{{ copied ? t('链接已复制') : '' }}</span>
  </div>
</template>

<style scoped>
.share { position: relative; display: grid; }
[role=status] {
  position: absolute; top: calc(100% + 6px); left: 50%; transform: translateX(-50%);
  color: var(--paper); background: var(--prose); font-size: 13px; padding: 5px 12px;
  border-radius: 12px; white-space: nowrap; pointer-events: none; transition: opacity .16s;
}
[role=status]:empty { opacity: 0; }
</style>
