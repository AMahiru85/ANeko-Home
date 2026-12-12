<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronLeft, ChevronRight, Download, File, FileImage, Folder } from '@lucide/vue';
import { sectionApi, usePageData, type Drive, type DriveFile } from '../lib/section-api';
import { useLanguage } from '../lib/language';
import type { Language } from '../lib/locale';
import PictureViewer from './PictureViewer.vue';
import RequestState from './RequestState.vue';

const props = defineProps<{ initialLanguage: Language; sample: Drive }>();
const { language, t } = useLanguage(props.initialLanguage);
const { data, error, reload } = usePageData(() => props.sample, signal => sectionApi.drive(language.value, signal));
const viewer = ref<InstanceType<typeof PictureViewer>>();
const index = ref(0);
const direction = ref('forward');
const folders = computed(() => data.value?.folders ?? []);
const slides = computed(() => [{ name: '根目录', files: data.value?.files ?? [] }, ...folders.value]);
const files = computed(() => slides.value.flatMap(slide => slide.files));
const current = computed(() => slides.value[index.value]);
const entries = computed(() => current.value.files.length + (index.value === 0 ? folders.value.length : 0));
const previews = computed(() => current.value.files.flatMap(file => file.preview ? [{ src: file.preview, title: file.name, download: file.url }] : []));
let touch: Touch | undefined;

function size(files: DriveFile[]) {
  const kilobytes = files.reduce((total, file) => total + file.bytes, 0) / 1024;
  return kilobytes >= 1024 ? `${(kilobytes / 1024).toFixed(1)} MB` : `${Math.round(kilobytes)} KB`;
}

function go(to: number) {
  if (to < 0 || to >= slides.value.length || to === index.value) return;
  direction.value = to > index.value ? 'forward' : 'back';
  index.value = to;
}

function swipe(event: TouchEvent) {
  if (!touch || event.touches.length) return;
  const end = event.changedTouches[0];
  const dx = end.clientX - touch.clientX;
  if (Math.abs(dx) > Math.max(50, Math.abs(end.clientY - touch.clientY))) go(index.value + (dx < 0 ? 1 : -1));
  touch = undefined;
}
</script>

<template>
  <RequestState v-if="!data" :language="language" :error="error" @retry="reload" />
  <section v-else class="drive">
    <h1 class="section-title">{{ t('云盘') }}</h1>
    <p>{{ t('公开文件') }} · {{ files.length }} {{ t('个项目') }} · {{ size(files) }}</p>
    <div class="explorer" @keydown.left.prevent="go(index - 1)" @keydown.right.prevent="go(index + 1)">
      <nav class="path" :aria-label="t('目录路径')">
        <button v-if="index" @click="go(0)">{{ t('根目录') }}</button>
        <ChevronRight v-if="index" :size="14" />
        <span aria-current="page">{{ t(current.name) }}</span>
      </nav>
      <div class="window" @touchstart="touch = $event.touches.length === 1 ? $event.touches[0] : undefined" @touchend="swipe">
        <Transition :name="direction">
          <div :key="index" class="listing">
            <div class="summary">
              <span>{{ t(current.name) }}</span>
              <small>{{ entries }} {{ t('个项目') }} · {{ size(index ? current.files : files) }}</small>
            </div>
            <template v-if="index === 0">
              <button v-for="(folder, position) in folders" :key="folder.name" class="row" @click="go(position + 1)">
                <Folder :size="18" />
                <span>{{ t(folder.name) }}<small>{{ folder.files.length }} {{ t('个项目') }}</small></span>
                <small>{{ size(folder.files) }}</small>
                <ChevronRight class="arrow" :size="16" />
              </button>
            </template>
            <div v-if="!entries" class="summary">{{ t('空文件夹') }}</div>
            <div v-for="file in current.files" :key="file.url" class="file">
              <button v-if="file.preview" class="row" @click="viewer?.open(previews.findIndex(image => image.download === file.url))">
                <FileImage :size="18" />
                <span>{{ file.name }}</span>
                <small>{{ size([file]) }}</small>
              </button>
              <a v-else class="row" :href="file.url" :download="file.name" data-astro-prefetch="false"><File :size="18" /><span>{{ file.name }}</span><small>{{ size([file]) }}</small></a>
              <a class="tool" :href="file.url" :download="file.name" data-astro-prefetch="false" :aria-label="`${t('下载')} · ${file.name}`" :title="t('下载')"><Download :size="16" /></a>
            </div>
          </div>
        </Transition>
      </div>
      <footer>
        <span aria-live="polite">{{ t('文件夹') }} {{ index + 1 }} / {{ slides.length }}</span>
        <div class="dots">
          <button v-for="(slide, i) in slides" :key="slide.name" :aria-current="i === index ? 'step' : undefined"
            :aria-label="t(slide.name)" :title="t(slide.name)" @click="go(i)" />
        </div>
        <div class="controls">
          <button class="tool" :aria-label="t('上一个目录')" :title="t('上一个目录')" :disabled="index === 0" @click="go(index - 1)"><ChevronLeft :size="16" /></button>
          <button class="tool" :aria-label="t('下一个目录')" :title="t('下一个目录')" :disabled="index === slides.length - 1" @click="go(index + 1)"><ChevronRight :size="16" /></button>
        </div>
      </footer>
    </div>
    <PictureViewer ref="viewer" :pictures="previews" :language="language" />
  </section>
</template>

<style scoped>
.drive { --inset: 24px; max-width: 892px; margin: clamp(35px, 10vh, 140px) auto 70px; }
p { font-size: 14px; margin: 10px 0 24px; color: var(--secondary); }
.explorer { font-size: 14px; border: 1px solid var(--line); background: white; }
.path, .summary, .row, .file, footer, .dots, .controls { display: flex; align-items: center; }
.path, .summary, .row, footer { padding-inline: var(--inset); }
.path, footer { position: relative; }
.path::before, .path::after, footer::before, footer::after { position: absolute; content: '+'; font: 25px/1 Arial, sans-serif; color: #939393; pointer-events: none; }
.path::before, .path::after { top: -13px; }
footer::before, footer::after { bottom: -13px; }
.path::before, footer::before { left: -8px; }
.path::after, footer::after { right: -8px; }
.path { min-height: 46px; gap: 10px; border-bottom: 1px solid var(--line); }
.path button { color: var(--secondary); padding-block: 10px; }
.path button:hover { color: var(--ink); }
.window { overflow: hidden; position: relative; touch-action: pan-y pinch-zoom; }
.listing { width: 100%; background: white; }
.summary { justify-content: space-between; min-height: 54px; }
.listing > :not(:first-child) { border-top: 1px solid var(--line); }
.row { text-align: left; width: 100%; min-height: 63px; gap: 12px; padding-block: 8px; }
.row > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
small { display: block; color: var(--secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
.arrow, .file .tool { color: var(--secondary); }
.row:hover, .file:hover { background: #f9f9f9; }
.file { padding-right: calc(var(--inset) - 10px); }
.file .row { min-width: 0; min-height: 52px; padding-right: 2px; }
.file a.tool { flex: none; }
.file a:hover { color: var(--ink); }
footer { justify-content: space-between; min-height: 58px; border-top: 1px solid var(--line); }
.dots { position: absolute; left: 50%; transform: translateX(-50%); max-width: 36%; overflow-x: auto; scrollbar-width: none; }
.dots button { flex-shrink: 0; width: 24px; height: 36px; display: grid; place-items: center; }
.dots button::before { content: ''; width: 7px; height: 7px; border-radius: 5px; background: #aaa; transition: width .25s, background .25s; }
.dots button[aria-current]::before { width: 19px; background: var(--ink); }
.controls { gap: 8px; }
.controls button.tool { border: 1px solid var(--line); width: 32px; height: 32px; }
.forward-leave-active, .back-leave-active { position: absolute; inset: 0; pointer-events: none; }
.forward-enter-active, .back-enter-active, .forward-leave-active, .back-leave-active { transition: transform .34s cubic-bezier(.22,.7,.25,1); }
.forward-enter-from, .back-leave-to { transform: translateX(100%); }
.back-enter-from, .forward-leave-to { transform: translateX(-100%); }
@media (max-width: 640px) {
  .drive { --inset: 14px; margin: 24px auto 50px; }
  footer { font-size: 12px; }
  .row { gap: 9px; }
  .dots button { width: 21px; }
  .controls { gap: 4px; }
}
@media (max-width: 360px) { .dots { display: none; } }
</style>
