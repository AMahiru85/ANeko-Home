<script setup lang="ts">
import { ref } from 'vue';
import { useButtonMagnet } from './button-motion';

const button = ref<HTMLElement | null>(null);
const { x, y } = useButtonMagnet(button);
</script>

<template>
  <div ref="button" class="button-magnet" :style="{ transform: `translate(${x}px, ${y}px)` }">
    <slot />
  </div>
</template>

<style scoped>
.button-magnet { position: relative; flex-shrink: 0; }
</style>
