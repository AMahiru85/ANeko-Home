<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../../lib/i18n';
import { localPath, type Locale } from '../../lib/locale';
import { api, usePageData, type PostSummary } from '../../lib/api';
import RequestState from '../../components/RequestState.vue';

const props = defineProps<{ initialLocale: Locale }>();
const { locale, t } = useLocale(props.initialLocale);
const { data: posts, error, reload } = usePageData(signal => api.posts(locale.value, signal));
const shortDate = new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', timeZone: 'UTC' });
const years = computed(() => {
  const groups = new Map<number, PostSummary[]>();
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
  return `${localPath('/blog/read', locale.value)}?slug=${encodeURIComponent(slug)}`;
}
</script>

<template>
  <RequestState v-if="!posts" :locale="locale" :error="error" @retry="reload" />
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
