<script setup lang="ts">
import { computed } from 'vue';
import type { Language } from '../lib/locale';
import { useLanguage } from '../lib/language';
import { sectionApi, usePageData } from '../lib/section-api';
import ArticleBody from './ArticleBody.vue';
import RequestState from './RequestState.vue';

const props = defineProps<{ initialLanguage: Language }>();
const { language, t } = useLanguage(props.initialLanguage);
const { data: post, error, reload } = usePageData(signal => {
  const slug = new URLSearchParams(location.search).get('slug') ?? '';
  return sectionApi.article(slug, language.value, signal);
});
const published = computed(() => {
  const date = post.value?.date;
  if (!date || !Number.isFinite(Date.parse(date))) return '';
  return new Intl.DateTimeFormat(language.value, {
    year: 'numeric', month: 'long', day: language.value === 'en' ? '2-digit' : 'numeric', timeZone: 'UTC',
  }).format(new Date(date));
});
</script>

<template>
  <RequestState v-if="!post" :language="language" :error="error" @retry="reload" />
  <article v-else>
    <header>
      <h1>{{ post.title }}</h1>
      <div class="byline">
        <time v-if="published" :datetime="post.date">{{ published }}</time>
        <span v-if="post.category">{{ post.category }}</span>
        <span v-if="post.minutes">{{ post.minutes }} {{ t('分钟阅读') }}</span>
      </div>
    </header>
    <ArticleBody :source="post.body" :language="language" />
  </article>
</template>

<style scoped>
  header { margin-bottom: 42px; }
  header h1 { font-size: 26px; line-height: 1.45; }
  .byline { display: flex; flex-wrap: wrap; gap: 0 12px; margin-top: 10px; font-size: 14px; color: var(--secondary); }
  .byline span::before { content: '·'; margin-right: 12px; }
  @media (max-width: 480px) { header h1 { font-size: 23px; } }
</style>
