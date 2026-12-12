<script setup lang="ts">
import { ChevronLeft, ChevronRight, Download, X } from '@lucide/vue';
import { computed, ref } from 'vue';
import { translate } from '../lib/language';
import type { Language } from '../lib/locale';

const props = defineProps<{ pictures: { src: string; title: string; download?: string }[]; language: Language }>();
const t = (label: string) => translate(label, props.language);
const dialog = ref<HTMLDialogElement>();
const index = ref(0);
const direction = ref(1);
const picture = computed(() => props.pictures[index.value]);
let start: Touch | undefined;

function open(at: number) {
  index.value = at;
  dialog.value?.showModal();
}

function move(by: number) {
  const count = props.pictures.length;
  direction.value = by;
  index.value = (index.value + by + count) % count;
}

function onSwipe(event: TouchEvent) {
  if (!start || event.touches.length) return;
  const end = event.changedTouches[0];
  const x = end.clientX - start.clientX;
  if (Math.abs(x) > Math.max(45, Math.abs(end.clientY - start.clientY))) {
    if (event.cancelable) event.preventDefault();
    move(x < 0 ? 1 : -1);
  }
  start = undefined;
}

defineExpose({ open });
</script>

<template>
  <dialog ref="dialog" :aria-label="t('相册')" @click.self="dialog?.close()"
    @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
    <template v-if="picture">
      <div class="viewer-bar">
        <span aria-live="polite">{{ index + 1 }} / {{ pictures.length }}</span>
        <a :href="picture.download || picture.src" download data-astro-prefetch="false" class="tool" :title="t('下载原图')" :aria-label="t('下载原图')"><Download :size="19" /></a>
        <button class="tool" :aria-label="t('关闭')" :title="t('关闭')" autofocus @touchend.prevent="dialog?.close()" @click="dialog?.close()"><X :size="22" /></button>
      </div>
      <Transition :name="direction > 0 ? 'next' : 'previous'">
        <img :key="picture.src" :src="picture.src" :alt="picture.title" @touchstart="start = $event.touches.length === 1 ? $event.touches[0] : undefined"
          @touchend="onSwipe" @touchcancel="start = undefined" />
      </Transition>
      <div class="viewer-caption">
        <button v-if="pictures.length > 1" class="tool" :aria-label="t('上一张')" :title="t('上一张')" @touchend.prevent="move(-1)" @click="move(-1)"><ChevronLeft /></button>
        <span>{{ picture.title }}</span>
        <button v-if="pictures.length > 1" class="tool" :aria-label="t('下一张')" :title="t('下一张')" @touchend.prevent="move(1)" @click="move(1)"><ChevronRight /></button>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
:global(html:has(dialog[open])) { overflow: hidden; }
dialog { position: fixed; inset: 0; padding: 0; border: 0; width: 100%; height: 100%; max-width: none; max-height: none; background: transparent; color: var(--prose); font-size: 14px; }
dialog[open] { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: 66px minmax(0, 1fr) 72px; place-items: center; overflow: hidden; }
dialog::backdrop { background: var(--paper, #f6f6f6); }
img { grid-area: 2 / 1; display: block; max-height: 100%; max-width: 94%; object-fit: contain; touch-action: pan-y pinch-zoom; }
.next-leave-active, .previous-leave-active { pointer-events: none; }
@media (prefers-reduced-motion: no-preference) {
  dialog[open], dialog[open]::backdrop { animation: viewer-in .2s ease-out; }
  .next-enter-active, .previous-enter-active, .next-leave-active, .previous-leave-active {
    transition: opacity .2s ease, transform .28s cubic-bezier(.22,1,.36,1);
  }
  .next-enter-from, .previous-leave-to { transform: translateX(36px); opacity: 0; }
  .previous-enter-from, .next-leave-to { transform: translateX(-36px); opacity: 0; }
}
@keyframes viewer-in { from { opacity: 0; } }
.viewer-bar, .viewer-caption { display: flex; align-items: center; gap: 12px; }
.tool { touch-action: manipulation; }
.viewer-bar { width: 100%; padding: 0 18px 0 26px; }
.viewer-bar span { margin-right: auto; font-variant-numeric: tabular-nums; }
.viewer-caption { width: min(94%, 420px); justify-content: center; text-align: center; }
.viewer-caption span { flex: 1; }
@media (max-width: 640px) { img { max-width: 100%; } }
</style>
