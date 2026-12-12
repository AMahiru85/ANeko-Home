<script setup lang="ts">
import { computed, ref } from 'vue';
import { pictures } from '../data/gallery';
import { sectionApi, usePageData } from '../lib/section-api';
import { useLanguage } from '../lib/language';
import type { Language } from '../lib/locale';
import PictureViewer from './PictureViewer.vue';
import RequestState from './RequestState.vue';
import SectionHeading from './SectionHeading.vue';

const props = defineProps<{ initialLanguage: Language }>();
const { language, t } = useLanguage(props.initialLanguage);
const { data, error, reload } = usePageData(
  () => pictures.map(item => ({ ...item, title: item.title[language.value] })),
  signal => sectionApi.gallery(language.value, signal),
);
const selected = ref('');
const collections = computed(() => [...new Set(data.value?.map(item => item.collection))]);
const filtered = computed(() => data.value?.filter(item => !selected.value || item.collection === selected.value) ?? []);
const viewer = ref<InstanceType<typeof PictureViewer>>();
const masonry = ref<HTMLElement>();
const minHeight = ref<string>();

function selectCollection(label: string) {
  if (label === selected.value) return;
  // Keep the tabs in place if a shorter collection would clamp the page scroll.
  minHeight.value = masonry.value && window.scrollY > 0
    ? `calc(100dvh - ${Math.floor(masonry.value.getBoundingClientRect().top)}px)`
    : undefined;
  selected.value = label;
}
</script>

<template>
  <RequestState v-if="!data" :language="language" :error="error" @retry="reload" />
  <SectionHeading v-else title="相册" :language="language" :count="filtered.length" :categories="collections"
    category-label="图片分类" :model-value="selected" @update:model-value="selectCollection" />
  <div :key="selected" ref="masonry" class="masonry filter-fade" :style="{ minHeight }">
    <p v-if="data && !data.length">{{ t('暂无图片') }}</p>
    <button v-for="(picture, index) in filtered" :key="picture.src" @click="viewer?.open(index)">
      <img :src="picture.src" :width="picture.width" :height="picture.height" :alt="picture.title"
        :loading="index < 4 ? 'eager' : 'lazy'" decoding="async" />
    </button>
  </div>
  <PictureViewer ref="viewer" :pictures="filtered" :language="language" />
</template>

<style scoped>
.masonry { --gutter: 16px; columns: 4; column-gap: var(--gutter); padding-bottom: 48px; }
.masonry button { display: block; width: 100%; break-inside: avoid; margin-bottom: var(--gutter); background: #ececec; cursor: zoom-in; }
.masonry img { display: block; width: 100%; height: auto; transition: opacity .25s; }
@media (hover:hover) { .masonry button:hover img { opacity: .84; } }
@media (max-width: 1100px) { .masonry { columns: 3; } }
@media (max-width: 690px) {
  .masonry { columns: 2; --gutter: 9px; }
}
</style>
