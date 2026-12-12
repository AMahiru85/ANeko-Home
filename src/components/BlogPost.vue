<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { localizedPath, type Language } from '../lib/locale';
import { useLanguage } from '../lib/language';
import { sectionApi, usePageData, type Article } from '../lib/section-api';
import RequestState from './RequestState.vue';

const props = defineProps<{ initialLanguage: Language; sample?: Article }>();
const { language, t } = useLanguage(props.initialLanguage);
const { data: post, error, reload } = usePageData(() => props.sample, signal => {
  const slug = new URLSearchParams(location.search).get('slug') ?? '';
  return sectionApi.article(slug, language.value, signal);
});
</script>

<template>
  <article>
    <a :href="localizedPath('/blog', language)"><ArrowLeft :size="15" /> {{ t('返回博客') }}</a>
    <RequestState v-if="!post" :language="language" :error="error" @retry="reload" />
    <template v-else>
      <h1>{{ post.title }}</h1>
      <div><time :datetime="post.date">{{ post.date }}</time> · {{ t(post.category) }} · {{ post.minutes }} {{ t('分钟') }}</div>
      <p v-for="(paragraph, i) in post.paragraphs" :key="i">{{ paragraph }}</p>
    </template>
  </article>
</template>

<style scoped>
  article { max-width: 660px; margin: 50px auto 90px; font-size: 17px; line-height: 1.95; color: #323232; }
  h1 { font-size: 32px; line-height: 1.4; color: var(--ink); margin: 26px 0 12px; }
  a, div { color: var(--secondary); font-size: 14px; }
  a { display: inline-flex; align-items: center; gap: 8px; }
  a:hover { color: var(--ink); }
  div { margin-bottom: 44px; }
  p + p { margin-top: 1.3em; }
  @media (max-width: 640px) {
    article { margin-top: 20px; padding: 0 6px; font-size: 16px; }
    h1 { font-size: 25px; }
  }
</style>
