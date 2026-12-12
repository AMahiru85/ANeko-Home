<script setup lang="ts">
import { computed } from 'vue';
import { useLanguage } from '../lib/language';
import { localizedPath, type Language } from '../lib/locale';
import { demoMode, sectionApi, usePageData, type PostSummary } from '../lib/section-api';
import RequestState from './RequestState.vue';

type Entry = Pick<PostSummary, 'slug' | 'title' | 'date'>;
const props = defineProps<{ initialLanguage: Language; sample?: Entry[] }>();
const { language, t } = useLanguage(props.initialLanguage);
const { data: posts, error, reload } = usePageData(() => props.sample, signal => sectionApi.posts(language.value, signal));
const shortDate = new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', timeZone: 'UTC' });
const years = computed(() => {
  const groups = new Map<number, Entry[]>();
  const ordered = [...(posts.value ?? [])].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  for (const post of ordered) {
    const year = new Date(post.date).getUTCFullYear();
    const entries = groups.get(year);
    if (entries) entries.push(post);
    else groups.set(year, [post]);
  }
  return [...groups];
});

function link(slug: string) {
  return demoMode ? localizedPath(`/blog/${slug}`, language.value) : `${localizedPath('/blog/read', language.value)}?slug=${encodeURIComponent(slug)}`;
}
</script>

<template>
  <RequestState v-if="!posts" :language="language" :error="error" @retry="reload" />
  <p v-else-if="!posts.length">{{ t('暂无文章') }}</p>
  <div v-else class="archive">
    <section v-for="[year, entries] in years" :key="year">
      <h2>{{ year }}</h2>
      <div>
        <a v-for="post in entries" :key="post.slug" :href="link(post.slug)">
          <span>{{ post.title }}</span>
          <time :datetime="post.date">{{ shortDate.format(new Date(post.date)) }}</time>
        </a>
      </div>
    </section>
  </div>
</template>

<style scoped>
  section { display: grid; grid-template-columns: 160px minmax(0, 1fr); }
  h2, time { color: var(--secondary); font-size: 15px; font-variant-numeric: tabular-nums; }
  h2 { align-self: start; padding-top: 12px; }
  a {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 0;
    border-bottom: var(--divider);
    transition: color .16s;
  }
  a:last-child { border-color: transparent; }
  a span { text-wrap: pretty; }
  time { margin-inline: 8px; white-space: nowrap; }
  .archive:has(a:focus-visible) { color: var(--secondary); }
  a:focus-visible { color: var(--ink); }
  @media (hover: hover) {
    .archive:has(a:hover) { color: var(--secondary); }
    a:hover { color: var(--ink); }
  }
  @media (max-width: 768px) {
    section { grid-template-columns: 64px minmax(0, 1fr); }
  }
</style>
