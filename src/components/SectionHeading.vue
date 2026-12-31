<script setup lang="ts">
import { translator } from '../lib/i18n';
import type { Locale } from '../navigation/paths';

const props = defineProps<{
  title: string;
  count: number;
  locale: Locale;
  categories?: string[];
  categoryLabel?: string;
}>();
const category = defineModel<string>({ default: '' });
const t = translator(() => props.locale);
</script>

<template>
  <div class="section-heading">
    <h1>{{ t(title) }}<sup>{{ count }}</sup></h1>
    <div v-if="categories?.length" class="section-tabs" role="group" :aria-label="t(categoryLabel || title)">
      <button v-for="label in ['', ...categories]" :key="label" :aria-pressed="category === label" @click="category = label">
        {{ label || t('全部') }}
      </button>
    </div>
    <div v-else-if="$slots.default" class="meta"><slot /></div>
  </div>
</template>

<style scoped>
  .section-heading {
    display: flex; align-items: center; justify-content: space-between; gap: 8px 20px;
    flex-wrap: wrap; padding: 24px 0 28px;
  }
  h1 { font-size: 30px; line-height: 1.35; }
  .section-tabs { max-inline-size: 100%; min-inline-size: 0; }
  .section-tabs button { max-inline-size: 100%; padding-block: 5px; overflow-wrap: anywhere; }
  sup { vertical-align: top; margin-left: 8px; color: var(--secondary); font-size: 13px; font-variant-numeric: tabular-nums; }
  .meta { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--secondary); }
  @media (max-width: 640px) {
    .section-heading { padding: 14px 0 18px; }
    h1 { font-size: 25px; }
    .meta { font-size: 13px; }
    .section-tabs { flex-basis: 100%; }
  }
</style>
