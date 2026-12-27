<script setup lang="ts">
import { computed } from 'vue';
import type { Locale } from '../../lib/locale';
import { useLocale } from '../../lib/i18n';
import { api, usePageData } from '../../lib/api';
import ArticleBody from './ArticleBody.vue';
import RequestState from '../../components/RequestState.vue';

const props = defineProps<{ initialLocale: Locale }>();
const { locale, t } = useLocale(props.initialLocale);
const { data: post, error, reload } = usePageData(signal => {
  const slug = new URLSearchParams(location.search).get('slug') ?? '';
  return api.article(slug, locale.value, signal);
});
const published = computed(() => {
  const date = post.value?.date;
  if (!date || !Number.isFinite(Date.parse(date))) return '';
  return new Intl.DateTimeFormat(locale.value, {
    year: 'numeric', month: 'long', day: locale.value === 'en' ? '2-digit' : 'numeric', timeZone: 'UTC',
  }).format(new Date(date));
});
</script>

<template>
  <RequestState v-if="!post" :locale="locale" :error="error" @retry="reload" />
  <article v-else>
    <header>
      <h1>{{ post.title }}</h1>
      <div class="byline">
        <time v-if="published" :datetime="post.date">{{ published }}</time>
        <span v-if="post.category">{{ post.category }}</span>
        <span v-if="post.minutes">{{ post.minutes }} {{ t('分钟阅读') }}</span>
      </div>
    </header>
    <ArticleBody :source="post.body" :locale="locale" />
  </article>
</template>

<style scoped>
  header { margin-bottom: 42px; }
  header h1 { font-size: 26px; line-height: 1.45; }
  .byline { display: flex; flex-wrap: wrap; gap: 0 12px; margin-top: 10px; font-size: 14px; color: var(--secondary); }
  .byline span::before { content: '·'; margin-right: 12px; }
  @media (max-width: 480px) { header h1 { font-size: 23px; } }
</style>
