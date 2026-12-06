<script setup lang="ts">
import { navigate } from 'astro:transitions/client';
import { onMounted, onUnmounted, ref } from 'vue';
import { useLanguage } from '../lib/language';
import { localizedPath, type Language } from '../lib/locale';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../lib/media-queries';
import { startTravelFlight } from '../lib/travel-flight-scene';

const TRAVEL_ORIGIN_STORAGE_KEY = 'gabriel:travel-origin';
const TRAVEL_RETURN_STORAGE_KEY = 'gabriel:travel-return';
const TRAVEL_ORIGIN_MAX_AGE_MS = 60_000;

const props = defineProps<{ initialLanguage: Language }>();
const { language, t: translateLabel } = useLanguage(props.initialLanguage);
const root = ref<HTMLElement>();
const galleryCanvas = ref<HTMLCanvasElement>();
const trailCanvas = ref<HTMLCanvasElement>();
const destination = ref('Bangkok');
const hasLoadFailed = ref(false);
const isLeaving = ref(false);
const eventListeners = new AbortController();
let stopScene: (() => void) | undefined;
let maskAnimation: Animation | undefined;
let maskOrigin = { x: .5, y: .5 };

function getMaskOrigin() {
  if (!matchMedia(MOBILE_VIEWPORT_QUERY).matches) return;
  try {
    const savedOrigin: { x?: number; y?: number; at?: number } | null =
      JSON.parse(sessionStorage.getItem(TRAVEL_ORIGIN_STORAGE_KEY) ?? 'null');
    if (!savedOrigin) return;
    const { x, y, at: savedAtMs } = savedOrigin;
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y) &&
      typeof savedAtMs === 'number' && Date.now() - savedAtMs < TRAVEL_ORIGIN_MAX_AGE_MS) {
      return { x, y };
    }
  } catch {}
}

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
  if (eventListeners.signal.aborted) return;
  try { sessionStorage.setItem(TRAVEL_RETURN_STORAGE_KEY, 'true'); } catch {}
  await navigate(localizedPath('/about', language.value));
}

function releaseScene() {
  stopScene?.();
  stopScene = undefined;
  maskAnimation?.cancel();
  maskAnimation = undefined;
}

onMounted(() => {
  if (!root.value || !galleryCanvas.value || !trailCanvas.value) return;
  maskOrigin = getMaskOrigin() ?? maskOrigin;
  root.value.style.clipPath = 'none';
  maskAnimation = animateMask(root.value, true);
  stopScene = startTravelFlight({
    galleryCanvas: galleryCanvas.value,
    trailCanvas: trailCanvas.value,
    root: root.value,
    onDestinationChange: name => { destination.value = name; },
    onReturn: () => { void returnToAbout(); },
    onError: () => { hasLoadFailed.value = true; },
  });

  const { signal } = eventListeners;
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    void returnToAbout();
  }, { signal });
  document.addEventListener('astro:before-swap', () => {
    if (document.documentElement.dataset.routeTransition !== 'language') {
      eventListeners.abort();
      releaseScene();
    }
  }, { signal });
});

onUnmounted(() => {
  eventListeners.abort();
  releaseScene();
});
</script>
<template>
  <main ref="root" class="travel-flight" :aria-label="translateLabel('互动旅行相册')" :aria-busy="isLeaving" data-travel-flight>
    <canvas ref="galleryCanvas" class="flight-canvas" :aria-label="translateLabel('飞越旅行照片')" />
    <canvas ref="trailCanvas" class="flight-trails" aria-hidden="true" />
    <p v-if="hasLoadFailed" class="flight-fallback" role="status">{{ translateLabel('旅行相册加载失败，请重试。') }}</p>
    <button class="flight-return" type="button" :aria-label="translateLabel('返回关于页面')" :disabled="isLeaving" @click="returnToAbout">
      <span class="sr-only">{{ destination }}</span>
      <span class="flight-return-caption">{{ translateLabel('点击返回') }}</span>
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
