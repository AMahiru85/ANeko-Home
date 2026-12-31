<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { columnWidths, layoutPhotos, photoId } from './gallery';
import { api, useResource } from '../../lib/api';
import { PROJECT } from '../../data/projects';
import { useLocale } from '../../lib/i18n';
import type { Locale } from '../../navigation/paths';
import GalleryActions from './GalleryActions.vue';
import PictureViewer from '../../components/PictureViewer.vue';
import RequestState from '../../components/RequestState.vue';
import SectionHeading from '../../components/SectionHeading.vue';

const props = defineProps<{ initialLocale: Locale }>();
const { locale, t } = useLocale(props.initialLocale);
const { data, error, reload } = useResource(signal => api.gallery(locale.value, signal));
const selected = ref('');
const collections = computed(() => [...new Set(data.value?.map(item => item.collection))]);
const filtered = computed(() => {
  const photos = data.value ?? [];
  return selected.value ? photos.filter(item => item.collection === selected.value) : photos;
});
const viewer = ref<InstanceType<typeof PictureViewer>>();
const masonry = ref<HTMLElement>();
const minHeight = ref<string>();
const columns = ref(4);
const width = ref(0);
const layout = computed(() => layoutPhotos(filtered.value, columns.value));
const grid = computed(() => {
  const gap = columns.value === 2 ? 9 : 16;
  const widths = columnWidths(layout.value.tracks, width.value, gap);
  return {
    '--gutter': `${gap}px`,
    gridTemplateColumns: widths.map(w => `minmax(0, ${w}fr)`).join(' '),
  };
});

function updateColumns() {
  columns.value = window.innerWidth <= 690 ? 2 : window.innerWidth <= 1100 ? 3 : 4;
  width.value = masonry.value?.getBoundingClientRect().width ?? 0;
}
onMounted(() => {
  updateColumns();
  window.addEventListener('resize', updateColumns);
});
onBeforeUnmount(() => window.removeEventListener('resize', updateColumns));

watch(data, photos => {
  const url = new URL(location.href);
  const id = url.searchParams.get('photo');
  if (!photos || !id) return;
  const index = photos.findIndex(photo => photoId(photo.src) === id);
  if (index !== -1) viewer.value?.open(index);
  url.searchParams.delete('photo');
  history.replaceState(history.state, '', url);
}, { flush: 'post' });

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
  <RequestState v-if="!data" :locale="locale" :error="error" @retry="reload" />
  <SectionHeading v-else :title="PROJECT.gallery.title" :locale="locale" :count="filtered.length" :categories="collections"
    category-label="图片分类" :model-value="selected" @update:model-value="selectCollection" />
  <div :key="selected" ref="masonry" class="masonry filter-fade" :style="[grid, { minHeight }]">
    <p v-if="data && !data.length">{{ t('暂无图片') }}</p>
    <button v-for="({ picture, style }, index) in layout.tiles" :key="picture.src" :style="style" @click="viewer?.open(index)">
      <img :src="picture.src" :width="picture.width" :height="picture.height" :alt="picture.title"
        :loading="index < 4 ? 'eager' : 'lazy'" decoding="async" />
    </button>
  </div>
  <PictureViewer ref="viewer" :pictures="filtered" :locale="locale" animated>
    <template #tools="{ picture }">
      <GalleryActions :key="picture.src" :picture="picture" :locale="locale" />
    </template>
  </PictureViewer>
</template>

<style scoped>
:global(html:has(.masonry)) { scrollbar-width: thin; scrollbar-color: #bdbdbd transparent; scrollbar-gutter: stable; }
.masonry { display: grid; column-gap: var(--gutter); align-items: start; padding-bottom: 48px; }
.masonry p { grid-column: 1 / -1; }
.masonry button { grid-row: 1; width: 100%; min-height: 0; background: #ececec; cursor: zoom-in; }
.masonry img { display: block; width: 100%; height: 100%; object-fit: contain; transition: opacity .25s; }
@media (hover:hover) { .masonry button:hover img { opacity: .84; } }
</style>
