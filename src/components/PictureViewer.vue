<script setup lang="ts">
import { ChevronLeft, ChevronRight, Download, X } from '@lucide/vue';
import { computed, nextTick, ref } from 'vue';
import { horizontalSwipe } from '../lib/horizontal-swipe';
import { translate } from '../lib/language';
import type { Language } from '../lib/locale';

const props = defineProps<{
  pictures: { src: string; title: string; download?: string }[];
  language: Language;
  animated?: boolean;
}>();
const t = (label: string) => translate(label, props.language);
const dialog = ref<HTMLDialogElement>();
const closing = ref(false);
const index = ref(-1);
const direction = ref(1);
const picture = computed(() => props.pictures[index.value]);
const swipe = horizontalSwipe(45, (step, event) => {
  if (event.cancelable) event.preventDefault();
  move(step);
});

async function open(at: number) {
  if (!props.pictures[at] || closing.value) return;
  index.value = at;
  await nextTick();
  dialog.value?.showModal();
}

async function close() {
  const el = dialog.value;
  if (!el?.open || closing.value) return;
  if (props.animated) {
    closing.value = true;
    await nextTick();
    // Keep the modal and its backdrop in the top layer until the exit finishes.
    await Promise.allSettled(el.getAnimations().map(animation => animation.finished));
  }
  el.close();
}

function move(by: number) {
  const count = props.pictures.length;
  if (closing.value || count < 2) return;
  direction.value = by;
  index.value = (index.value + by + count) % count;
}

defineExpose({ open });
</script>

<template>
  <dialog ref="dialog" :class="{ animated, closing }" :aria-label="t('相册')" @click.self="close"
    @cancel.prevent="close" @close="index = -1; closing = false"
    @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
    <template v-if="picture">
      <div class="viewer-bar">
        <span aria-live="polite">{{ index + 1 }} / {{ pictures.length }}</span>
        <slot name="tools" :picture="picture" />
        <a :href="picture.download || picture.src" download data-astro-prefetch="false" class="tool" :title="t('下载原图')" :aria-label="t('下载原图')"><Download :size="19" /></a>
        <button class="tool" :aria-label="t('关闭')" :title="t('关闭')" autofocus @click="close"><X :size="22" /></button>
      </div>
      <Transition :name="direction > 0 ? 'next' : 'previous'">
        <img :key="picture.src" :src="picture.src" :alt="picture.title" v-on="swipe" />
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
  dialog[open].animated { animation: viewer-enter .3s cubic-bezier(.22,1,.36,1); }
  dialog[open].closing { animation: viewer-exit .18s ease-in both; pointer-events: none; }
  dialog[open].closing::backdrop { animation: viewer-out .18s ease-in both; }
  .next-enter-active, .previous-enter-active, .next-leave-active, .previous-leave-active {
    transition: opacity .2s ease, transform .28s cubic-bezier(.22,1,.36,1);
  }
  .next-enter-from, .previous-leave-to { transform: translateX(36px); opacity: 0; }
  .previous-enter-from, .next-leave-to { transform: translateX(-36px); opacity: 0; }
}
@keyframes viewer-in { from { opacity: 0; } }
@keyframes viewer-out { to { opacity: 0; } }
@keyframes viewer-enter { from { opacity: 0; transform: translateY(12px) scale(.95); } }
@keyframes viewer-exit { to { opacity: 0; transform: translateY(8px) scale(.96); } }
.viewer-bar, .viewer-caption { display: flex; align-items: center; gap: 12px; }
.tool { touch-action: manipulation; }
.viewer-bar { width: 100%; padding: 0 18px 0 26px; z-index: 1; }
.viewer-bar span { margin-right: auto; font-variant-numeric: tabular-nums; }
.viewer-caption { width: min(94%, 420px); justify-content: center; text-align: center; }
.viewer-caption span { flex: 1; }
@media (max-width: 640px) {
  img { max-width: 100%; }
  .animated .viewer-bar { padding: 0 10px 0 16px; gap: 6px; }
}
</style>
