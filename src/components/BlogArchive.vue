<script setup lang="ts">
import { computed, ref } from 'vue';
import { useLanguage } from '../lib/language';
import { localizedPath, type Language } from '../lib/locale';
import { demoMode, sectionApi, usePageData, type PostSummary } from '../lib/section-api';
import RequestState from './RequestState.vue';

const props = defineProps<{ initialLanguage: Language; sample: PostSummary[] }>();
const { language, t } = useLanguage(props.initialLanguage);
const { data: posts, error, reload } = usePageData(() => props.sample, signal => sectionApi.posts(language.value, signal));
const category = ref('');
const categories = computed(() => [...new Set(posts.value?.map(post => post.category))]);
const filtered = computed(() => posts.value?.filter(post => !category.value || post.category === category.value) ?? []);
const years = computed(() => [...new Set(filtered.value.map(post => post.date.slice(0, 4)))].sort().reverse());
const shortDate = computed(() => new Intl.DateTimeFormat(language.value, { month: 'short', day: 'numeric', timeZone: 'UTC' }));
function link(slug: string) {
  return demoMode ? localizedPath(`/blog/${slug}`, language.value) : `${localizedPath('/blog/read', language.value)}?slug=${encodeURIComponent(slug)}`;
}
</script>

<template>
  <RequestState v-if="!posts" :language="language" :error="error" @retry="reload" />
  <div v-else class="archive">
    <div class="filters" role="group" :aria-label="t('文章分类')">
      <h1><button :aria-pressed="!category" @click="category = ''">{{ t('博客') }}</button></h1>
      <button v-for="name in categories" :key="name" :aria-pressed="category === name" @click="category = name">{{ t(name) }}</button>
    </div>
    <p v-if="!posts.length">{{ t('暂无文章') }}</p>
    <section v-for="year in years" :key="`${category}-${year}`" class="section-reveal">
      <h2>{{ year }}</h2>
      <a v-for="post in filtered.filter(item => item.date.startsWith(year))" :key="post.slug" :href="link(post.slug)">
        <span>{{ post.title }}</span>
        <small><time :datetime="post.date">{{ shortDate.format(new Date(post.date)) }}</time> · {{ post.minutes }} {{ t('分钟') }}</small>
      </a>
    </section>
  </div>
</template>

<style scoped>
  .archive { max-width: 660px; margin: 56px auto 110px; }
  .filters { display: flex; flex-wrap: wrap; align-items: baseline; gap: 20px; margin-bottom: 55px; }
  h1, button { font-size: 30px; }
  button { color: #a5a5a5; transition: color .2s; }
  button:hover, button[aria-pressed=true] { color: var(--ink); }
  section { position: relative; isolation: isolate; padding-top: 47px; }
  section + section { margin-top: 40px; }
  h2 { position: absolute; z-index: -1; top: 0; left: -42px; font-size: 126px; line-height: .93; color: transparent; -webkit-text-stroke: 5px #eaeaea; }
  a { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; width: fit-content; padding: 10px 0; font-size: 18px; color: #515151; transition: color .18s; }
  small { white-space: nowrap; color: #858585; font-size: 13px; }
  a:hover, a:hover small { color: var(--ink); }
  @media (max-width: 790px) {
    .archive { margin: 32px auto 70px; padding-inline: 10px; }
    .filters { gap: 15px; margin-bottom: 40px; }
    h1, button { font-size: 23px; }
    h2 { left: -12px; font-size: 92px; -webkit-text-stroke-width: 3px; }
    section { padding-top: 33px; }
    a { font-size: 16px; }
    small { font-size: 12px; }
  }
  @media (max-width: 480px) { a { display: grid; gap: 4px; } }
</style>
