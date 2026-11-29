<script setup lang="ts">
import { computed } from 'vue';
import { BUTTON_ICONS, type ButtonIconName } from '../lib/button-icons';

const props = withDefaults(defineProps<{ name: ButtonIconName; color?: string }>(), { color: 'currentColor' });
const icon = computed(() => BUTTON_ICONS[props.name]);
</script>
<template>
  <svg :width="typeof icon.width === 'number' ? icon.width / 10 + 'rem' : icon.width" :height="typeof icon.height === 'number' ? icon.height / 10 + 'rem' : icon.height" :viewBox="icon.viewBox" fill="none" xmlns="http://www.w3.org/2000/svg" :color="color" :overflow="icon.overflow ?? undefined" aria-hidden="true" focusable="false">
    <rect v-for="(rect, index) in icon.rects" :key="'rect-' + index" :x="rect.x" :y="rect.y" :width="rect.width" :height="rect.height" :rx="rect.rx" :stroke="rect.stroke" :stroke-width="rect.strokeWidth" :stroke-linejoin="rect.strokeLinejoin" />
    <path v-for="(path, index) in icon.paths" :key="index" :d="path.d" :fill="path.fill" :stroke="path.stroke" :stroke-width="path.strokeWidth" :stroke-linecap="path.strokeLinecap" :stroke-linejoin="path.strokeLinejoin" />
  </svg>
</template>
