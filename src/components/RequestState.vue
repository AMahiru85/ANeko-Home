<script setup lang="ts">
import { RefreshCw } from '@lucide/vue';
import { translate } from '../lib/language';
import type { Language } from '../lib/locale';

defineProps<{ language: Language; error: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <p role="status">
    {{ translate(error || '正在加载', language) }}
    <button v-if="error" class="tool" :aria-label="translate('重试', language)" :title="translate('重试', language)" @click="$emit('retry')">
      <RefreshCw :size="16" />
    </button>
  </p>
</template>

<style scoped>
p { display: flex; justify-content: center; align-items: center; gap: 10px; margin-top: 25vh; color: var(--secondary); }
</style>
