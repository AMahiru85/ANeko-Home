<script setup lang="ts">
import { ArrowUpRight, BookMarked, GitFork, Star } from '@lucide/vue';
import { computed, onMounted, ref } from 'vue';
import { repository } from './github-repo';
import { translator } from '../../lib/i18n';
import type { Locale } from '../../navigation/paths';

const { repo, locale } = defineProps<{ repo: string; locale: Locale }>();
const t = translator(() => locale);
const [owner, name] = repo.split('/');
const info = ref<Awaited<ReturnType<typeof repository>>>();
const avatarFailed = ref(false);
const count = computed(() => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }));

onMounted(async () => {
  try { info.value = await repository(repo); }
  catch { /* The repository link is still useful offline or when rate limited. */ }
});
</script>

<template>
  <a class="repo" :href="'https://github.com/' + repo" target="_blank" rel="noopener noreferrer">
    <span class="repo-heading">
      <img v-if="info?.avatar && !avatarFailed" :src="info.avatar" width="30" height="30" referrerpolicy="no-referrer" alt="" @error="avatarFailed = true" />
      <BookMarked v-else :size="21" aria-hidden="true" />
      <span><span class="owner">{{ owner }} / </span>{{ name }}</span>
      <ArrowUpRight class="arrow" :size="17" aria-hidden="true" />
    </span>
    <span v-if="info?.description">{{ info.description }}</span>
    <span class="repo-meta">
      <span>GitHub</span>
      <template v-if="info">
        <span v-if="info.language">{{ info.language }}</span>
        <span :title="t('{count} 个星标', { count: info.stars })"><Star :size="15" :aria-label="t('星标')" />{{ count.format(info.stars) }}</span>
        <span :title="t('{count} 次复刻', { count: info.forks })"><GitFork :size="15" :aria-label="t('复刻')" />{{ count.format(info.forks) }}</span>
      </template>
    </span>
  </a>
</template>

<style scoped>
.repo {
  display: grid; gap: 10px; padding: 19px 22px; line-height: 1.6;
  border: var(--divider); border-radius: 20px; color: var(--prose);
  background: rgb(255 255 255 / .55); transition: background-color .2s, border-color .2s;
}
.repo-heading, .repo-meta, .repo-meta span { display: flex; align-items: center; }
.repo-heading { gap: 12px; color: var(--ink); font-size: 17px; }
.repo-heading img { flex: none; border-radius: 50%; filter: grayscale(.55); }
.repo :deep(svg) { flex: none; stroke-width: 1.6; }
.repo-meta, .owner { color: var(--secondary); }
.repo-meta { font-size: 13px; gap: 6px 16px; flex-wrap: wrap; font-variant-numeric: tabular-nums; }
.repo-meta span { gap: 5px; }
.arrow { margin-left: auto; color: var(--secondary); transition: translate .2s; }
.repo:is(:hover, :focus-visible) { background: rgb(255 255 255 / .85); border-color: var(--line); }
.repo:is(:hover, :focus-visible) .arrow { translate: 2px -2px; }
@media (max-width: 480px) {
  .repo { padding: 16px; }
  .repo-heading { font-size: 16px; gap: 9px; }
  .repo-meta { gap: 5px 12px; }
}
</style>
