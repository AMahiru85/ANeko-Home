<script setup lang="ts">
import { computed } from 'vue';
import type { Language } from '../lib/locale';
import { useLanguage } from '../lib/language';
import { sectionApi, usePageData, type Article } from '../lib/section-api';
import RequestState from './RequestState.vue';

const props = defineProps<{ initialLanguage: Language; sample?: Pick<Article, 'title' | 'date' | 'paragraphs'> }>();
const { language } = useLanguage(props.initialLanguage);
const { data: post, error, reload } = usePageData(() => props.sample, signal => {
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
      <time v-if="published" :datetime="post.date">{{ published }}</time>
    </header>
    <p v-for="(paragraph, i) in post.paragraphs" :key="i">{{ paragraph }}</p>
  </article>
</template>

<style scoped>
  header { margin-bottom: 42px; }
  time { color: var(--secondary); }
  p { color: var(--prose); }
  p + p { margin-top: 28px; }
</style>
