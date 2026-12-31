<script setup lang="ts">
import { RefreshCw } from '@lucide/vue';
import { translator } from '../lib/i18n';
import type { Locale } from '../navigation/paths';

const { locale } = defineProps<{ locale: Locale; error: string }>();
const t = translator(() => locale);
defineEmits<{ retry: [] }>();
</script>

<template>
  <p role="status">
    {{ t(error || '正在加载') }}
    <button v-if="error" class="tool" :aria-label="t('重试')" :title="t('重试')" @click="$emit('retry')">
      <RefreshCw :size="16" />
    </button>
  </p>
</template>

<style scoped>
p { display: flex; justify-content: center; align-items: center; gap: 10px; margin-top: 25vh; color: var(--secondary); }
</style>
