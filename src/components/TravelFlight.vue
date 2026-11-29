<script setup lang="ts">
import { navigate } from 'astro:transitions/client';
import { onMounted, onUnmounted, ref } from 'vue';
import { startTravelFlight } from '../lib/travel-flight-scene';
import { useLanguage } from '../lib/language';
import { localizedPath, type Language } from '../lib/locale';

const props = defineProps<{ initialLanguage: Language }>();
const { language, t } = useLanguage(props.initialLanguage);
const root = ref<HTMLElement>();
const galleryCanvas = ref<HTMLCanvasElement>();
const trailCanvas = ref<HTMLCanvasElement>();
const destination = ref('Bangkok');
const loadFailed = ref(false);
const isLeaving = ref(false);
let stopScene: (() => void) | undefined;
let removeListeners: (() => void) | undefined;
let transition: Animation | undefined;
let origin = { x: .5, y: .5 };

function animateMask(element: HTMLElement, isEntering: boolean) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const center = origin.x * 100 + '% ' + origin.y * 100 + '%';
  const expanded = { clipPath: 'circle(' + Math.hypot(innerWidth, innerHeight) + 'px at ' + center + ')' };
  const collapsed = { clipPath: 'circle(0px at ' + center + ')' };
  return element.animate(isEntering ? [collapsed, expanded] : [expanded, collapsed], {
    duration: isEntering ? 1200 : 820,
    easing: 'cubic-bezier(.32,0,0,1)',
    fill: isEntering ? 'none' : 'forwards',
  });
}

async function returnToAbout() {
  if (isLeaving.value || !root.value) return;
  isLeaving.value = true;
  try { sessionStorage.setItem('gabriel:travel-return', 'true'); } catch {}
  transition?.cancel();
  transition = animateMask(root.value, false);
  await transition?.finished.catch(() => {});
  await navigate(localizedPath('/about', language.value));
}

onMounted(() => {
  const element = root.value;
  if (!element || !galleryCanvas.value || !trailCanvas.value) return;
  if (innerWidth <= 768) {
    try {
      const saved = JSON.parse(sessionStorage.getItem('gabriel:travel-origin') || 'null');
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && Date.now() - saved.at < 60000) {
        origin = { x: saved.x, y: saved.y };
      }
    } catch {}
  }
  element.style.clipPath = 'none';
  transition = animateMask(element, true);
  stopScene = startTravelFlight(
    galleryCanvas.value,
    trailCanvas.value,
    element,
    name => { destination.value = name; },
    () => { loadFailed.value = true; },
  );

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    void returnToAbout();
  };
  const handleReturn = () => { void returnToAbout(); };
  const handleBeforeSwap = () => {
    if (document.documentElement.dataset.routeTransition === 'language') return;
    stopScene?.();
    transition?.cancel();
  };
  window.addEventListener('keydown', handleKeyDown);
  element.addEventListener('flight:return', handleReturn);
  document.addEventListener('astro:before-swap', handleBeforeSwap);
  removeListeners = () => {
    window.removeEventListener('keydown', handleKeyDown);
    element.removeEventListener('flight:return', handleReturn);
    document.removeEventListener('astro:before-swap', handleBeforeSwap);
  };
});

onUnmounted(() => {
  stopScene?.();
  transition?.cancel();
  removeListeners?.();
});
</script>
<template>
  <main ref="root" class="travel-flight" :aria-label="t('互动旅行相册')" :aria-busy="isLeaving" data-travel-flight>
    <canvas ref="galleryCanvas" class="flight-canvas" :aria-label="t('飞越旅行照片')" />
    <canvas ref="trailCanvas" class="flight-trails" aria-hidden="true" />
    <p v-if="loadFailed" class="flight-fallback" role="status">{{ t('旅行相册加载失败，请重试。') }}</p>
    <button class="flight-return" type="button" :aria-label="t('返回关于页面')" :disabled="isLeaving" @click="returnToAbout">
      <span class="sr-only">{{ destination }}</span><span class="flight-return-caption">{{ t('点击返回') }}</span>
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
