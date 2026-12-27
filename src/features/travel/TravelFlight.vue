<script setup lang="ts">
import { navigate } from 'astro:transitions/client';
import { onMounted, onUnmounted, ref } from 'vue';
import { useLocale } from '../../lib/i18n';
import { localPath, type Locale } from '../../lib/locale';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../../lib/media-queries';
import { startScene } from './scene';
import { markTravelReturn, travelMaskOrigin } from './navigation';

const props = defineProps<{ initialLocale: Locale }>();
const { locale, t } = useLocale(props.initialLocale);
const root = ref<HTMLElement>();
const galleryCanvas = ref<HTMLCanvasElement>();
const trailCanvas = ref<HTMLCanvasElement>();
const failed = ref(false);
const isLeaving = ref(false);
const events = new AbortController();
let stopScene: (() => void) | undefined;
let maskAnimation: Animation | undefined;
let maskOrigin = { x: .5, y: .5 };

function animateMask(element: HTMLElement, isEntering: boolean) {
  if (matchMedia(REDUCED_MOTION_QUERY).matches) return;
  const center = `${maskOrigin.x * 100}% ${maskOrigin.y * 100}%`;
  const expanded = { clipPath: `circle(${Math.hypot(innerWidth, innerHeight)}px at ${center})` };
  const collapsed = { clipPath: `circle(0px at ${center})` };
  return element.animate(isEntering ? [collapsed, expanded] : [expanded, collapsed], {
    duration: isEntering ? 1200 : 820,
    easing: 'cubic-bezier(.32,0,0,1)',
    fill: isEntering ? 'none' : 'forwards',
  });
}

async function returnToAbout() {
  if (isLeaving.value || !root.value) return;
  isLeaving.value = true;
  maskAnimation?.cancel();
  maskAnimation = animateMask(root.value, false);
  await maskAnimation?.finished.catch(() => {});
  if (events.signal.aborted) return;
  markTravelReturn();
  await navigate(localPath('/about', locale.value));
}

function releaseScene() {
  stopScene?.();
  stopScene = undefined;
  maskAnimation?.cancel();
  maskAnimation = undefined;
}

onMounted(() => {
  if (!root.value || !galleryCanvas.value || !trailCanvas.value) return;
  if (matchMedia(MOBILE_VIEWPORT_QUERY).matches) maskOrigin = travelMaskOrigin() ?? maskOrigin;
  root.value.style.clipPath = 'none';
  maskAnimation = animateMask(root.value, true);
  stopScene = startScene({
    galleryCanvas: galleryCanvas.value,
    trailCanvas: trailCanvas.value,
    root: root.value,
    onReturn: () => { void returnToAbout(); },
    onError: () => { failed.value = true; },
  });

  const { signal } = events;
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    void returnToAbout();
  }, { signal });
  document.addEventListener('astro:before-swap', () => {
    if (document.documentElement.dataset.routeTransition !== 'language') {
      events.abort();
      releaseScene();
    }
  }, { signal });
});

onUnmounted(() => {
  events.abort();
  releaseScene();
});
</script>
<template>
  <main ref="root" class="travel-flight" :aria-label="t('互动旅行相册')" :aria-busy="isLeaving">
    <canvas ref="galleryCanvas" class="flight-canvas" :aria-label="t('飞越旅行照片')" />
    <canvas ref="trailCanvas" class="flight-trails" aria-hidden="true" />
    <p v-if="failed" class="flight-fallback" role="status">{{ t('旅行相册加载失败，请重试。') }}</p>
    <button class="flight-return" type="button" :aria-label="t('返回关于页面')" :disabled="isLeaving" @click="returnToAbout">
      <span class="flight-return-caption">{{ t('点击返回') }}</span>
    </button>
  </main>
</template>
<style scoped>
.travel-flight {position:fixed;inset:0;z-index:70;overflow:hidden;background:#fff;touch-action:none;cursor:pointer;clip-path:circle(0);}
.flight-canvas,.flight-trails {position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;}
.flight-trails {z-index:2;}
.flight-return {position:absolute;z-index:3;bottom:8.6rem;left:50%;translate:-50% 0;display:flex;flex-direction:column;align-items:center;padding:0;border:0;background:transparent;cursor:pointer;}
.flight-return-caption {font-size:1.4rem;color:rgb(26 26 26 / 28%);white-space:nowrap;}
.flight-return:focus-visible {outline:2px solid #1a1a1a;outline-offset:.8rem;}
.flight-fallback {position:absolute;top:40%;left:50%;translate:-50% -50%;font-size:1.6rem;color:#9f9f9f;text-align:center;max-width:80%;}
@media(max-width:768px) {.flight-return {bottom:4.4rem;}}
</style>
