<script setup lang="ts">
import { ref } from 'vue';
import { useButtonMagnet } from '../lib/button-motion';

const buttonContainer = ref<HTMLElement | null>(null);
const { x, y } = useButtonMagnet(buttonContainer);
</script>

<template>
  <div ref="buttonContainer" class="button-magnet" :style="{ transform: `translate(${x}px, ${y}px)` }">
    <slot />
  </div>
</template>

<style scoped>
.button-magnet { position: relative; flex-shrink: 0; }
</style>
