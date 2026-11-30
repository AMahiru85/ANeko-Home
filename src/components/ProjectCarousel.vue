<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { getProjectVideoSource, wrapProjectIndex, type Project } from '../data/projects';
import { CARD_MAGNET, CAROUSEL_OPACITY_EASING, CAROUSEL_ROUTE_EASING, getCardMagneticTarget, MotionValue } from '../lib/carousel-motion';
import { getPreloadedPreviewUrl } from '../lib/home-assets';
import { getHomeIntroSnapshot, HOME_INTRO_STAGE, subscribeHomeIntro, type HomeIntroSnapshot } from '../lib/home-intro';
import { useLanguage } from '../lib/language';
import { isAboutPath, isHomePath, type Language } from '../lib/locale';

type CardMotion = {
  x: MotionValue;
  y: MotionValue;
  rotation: MotionValue;
  scale: MotionValue;
  opacity: MotionValue;
  magnetX: MotionValue;
  magnetY: MotionValue;
  magnetEnabled: boolean;
  magnetInRange: boolean;
  elements?: {
    card: HTMLElement;
    magnet: HTMLElement | null;
    layers: NodeListOf<HTMLElement>;
  };
};

type CarouselRoutePhase = 'home' | 'exiting-about' | 'about' | 'returning-home';

const STACK_RADIUS = 3;
const MOBILE_MAX_WIDTH = 768;
const MAGNET_RESUME_DELAY = 1250;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const props = defineProps<{ initialLanguage: Language; projects: readonly Project[]; startsOnAbout: boolean }>();
const { language, t } = useLanguage(props.initialLanguage);
const initialIntro = getHomeIntroSnapshot();
const isIntroPlaying = ref(initialIntro.playing);
const introStage = ref(initialIntro.stage);
const cursor = ref(0);
const isDragging = ref(false);
const isMobile = ref(false);
const isMounted = ref(false);
const routePhase = ref<CarouselRoutePhase>(props.startsOnAbout ? 'about' : 'home');

const visitedCardKeys = reactive(new Set<number>());
const activeProjectIndex = computed(() => props.projects.length ? wrapProjectIndex(cursor.value, props.projects.length) : 0);
const isAboutRoute = computed(() => routePhase.value === 'exiting-about' || routePhase.value === 'about');
// Absolute keys retain all overlapping cards when the cursor wraps around the project list.
const cardStack = computed(() => {
  if (!props.projects.length) return [];
  return Array.from({ length: STACK_RADIUS * 2 + 1 }, (_, stackIndex) => {
    const offset = stackIndex - STACK_RADIUS;
    const key = cursor.value + offset;
    return { key, offset, project: props.projects[wrapProjectIndex(key, props.projects.length)] };
  });
});

const cardMotions = new Map<number, CardMotion>();
const previewVideos = new Map<number, HTMLVideoElement>();
const topMask = ref<HTMLElement>();
const bottomMask = ref<HTMLElement>();
const maskOffset = new MotionValue(0);
const maskOpacity = new MotionValue(1);

let viewportHeight = 0;
let frameId = 0;
let lastFrameTime = 0;
let nextWheelTime = 0;
let lastKeyRepeatTime = 0;
let lastDragTime = 0;
let magnetResumeTime = 0;
let magnetResumeTimer = 0;
let routeTimer = 0;
let unsubscribeIntro: (() => void) | undefined;
const dragPointer = { id: null as number | null, x: 0, y: 0, captured: false, advanced: false };

function canInteract() {
  return isMounted.value && !isIntroPlaying.value && routePhase.value === 'home' && isHomePath(location.pathname);
}

function getRouteDuration() {
  if (routePhase.value === 'returning-home') return isMobile.value ? .5 : .65;
  if (routePhase.value === 'exiting-about') return isMobile.value ? .42 : .52;
  return isMobile.value ? .8 : 1.2;
}

function getStackPosition(offset: number) {
  if (offset === 0) return { y: 0, rotation: 0, scale: 1 };

  const direction = Math.sign(offset);
  const mobile = isMobile.value;
  const distance = viewportHeight * (mobile ? .37 : .4) + (Math.abs(offset) - 1) * (mobile ? 43 : 35);
  return { y: direction * distance, rotation: direction * (mobile ? 93 : 98), scale: mobile ? .76 : .8 };
}

function getRoutePosition(offset: number) {
  const position = getStackPosition(offset);
  if (isAboutRoute.value) {
    if (offset === 0) return { ...position, x: Math.max(window.innerWidth * .6, 420), opacity: 1 };
    return { ...position, x: 0, y: Math.sign(offset) * viewportHeight * .6, opacity: 0 };
  }
  return { ...position, x: 0, opacity: offset === 0 ? 1 : 0 };
}

function drawCard(motion: CardMotion) {
  if (!motion.elements) return;
  const { card, magnet, layers } = motion.elements;
  card.style.transform = `translateX(${motion.x.value}px) translateY(${motion.y.value}px) scale(${motion.scale.value}) rotateX(${motion.rotation.value}deg)`;
  if (magnet) magnet.style.transform = `translateX(${motion.magnetX.value}px) translateY(${motion.magnetY.value}px)`;
  layers.forEach(layer => { layer.style.opacity = String(motion.opacity.value); });
}

function draw() {
  cardMotions.forEach(drawCard);
  if (topMask.value) {
    topMask.value.style.transform = `translateY(${-maskOffset.value}px)`;
    topMask.value.style.opacity = String(maskOpacity.value);
  }
  if (bottomMask.value) {
    bottomMask.value.style.transform = `translateY(${maskOffset.value}px)`;
    bottomMask.value.style.opacity = String(maskOpacity.value);
  }
}

function renderFrame(now: number) {
  const deltaSeconds = (now - lastFrameTime) / 1000;
  lastFrameTime = now;
  frameId = 0;
  let moving = false;
  const step = (value: MotionValue) => {
    value.step(deltaSeconds);
    moving ||= value.moving;
  };
  cardMotions.forEach(({ x, y, rotation, scale, opacity, magnetX, magnetY }) => {
    [x, y, rotation, scale, opacity, magnetX, magnetY].forEach(step);
  });
  step(maskOffset);
  step(maskOpacity);
  draw();
  if (moving) frameId = requestAnimationFrame(renderFrame);
}

function requestFrame() {
  if (frameId) return;
  lastFrameTime = performance.now();
  frameId = requestAnimationFrame(renderFrame);
}

function releaseMagnet(motion: CardMotion, disabling = false) {
  motion.magnetInRange = false;
  if (disabling && Math.hypot(motion.magnetX.value, motion.magnetY.value) <= .5) {
    motion.magnetX.set(0);
    motion.magnetY.set(0);
    return;
  }
  motion.magnetX.spring(0, CARD_MAGNET.releaseSpring, true);
  motion.magnetY.spring(0, CARD_MAGNET.releaseSpring, true);
}

function syncMagnetAvailability() {
  const enabled = canInteract() && !isMobile.value && !isDragging.value && performance.now() >= magnetResumeTime;
  cardMotions.forEach((motion, key) => {
    const shouldEnable = enabled && key === cursor.value;
    if (motion.magnetEnabled && !shouldEnable) releaseMagnet(motion, true);
    motion.magnetEnabled = shouldEnable;
  });
  draw();
  requestFrame();
}

function handleMagnetMove(event: MouseEvent) {
  const motion = cardMotions.get(cursor.value);
  const magnet = motion?.elements?.magnet;
  if (!motion?.magnetEnabled || !magnet) return;

  // Measure the rendered position so the offset includes the current animation.
  const bounds = magnet.getBoundingClientRect();
  const target = getCardMagneticTarget(event.clientX - bounds.left - bounds.width / 2, event.clientY - bounds.top - bounds.height / 2);
  if (target) {
    motion.magnetX.spring(target.x, CARD_MAGNET.spring, true);
    motion.magnetY.spring(target.y, CARD_MAGNET.spring, true);
    motion.magnetInRange = true;
  } else if (motion.magnetInRange) {
    releaseMagnet(motion);
  }
  requestFrame();
}

function handleMagnetLeave() {
  cardMotions.forEach(motion => {
    if (motion.magnetInRange) releaseMagnet(motion);
  });
  requestFrame();
}

function deferMagnetAfterReturn() {
  magnetResumeTime = performance.now() + MAGNET_RESUME_DELAY;
  window.clearTimeout(magnetResumeTimer);
  magnetResumeTimer = window.setTimeout(() => {
    magnetResumeTime = 0;
    syncMagnetAvailability();
  }, MAGNET_RESUME_DELAY);
}

function syncVideoPlayback() {
  previewVideos.forEach((video, key) => {
    if (key === cursor.value && routePhase.value !== 'about') void video.play().catch(() => {});
    else video.pause();
  });
}

function setPreviewLabel(video: HTMLVideoElement, project: Project) {
  video.setAttribute('aria-label', `${project.title} ${t('预览')}`);
}

function bindVideoSlot(key: number, project: Project, element: unknown) {
  if (!(element instanceof HTMLElement)) return;

  const previewSource = getProjectVideoSource(project, isMobile.value);
  const source = getPreloadedPreviewUrl(previewSource) ?? previewSource;
  let video = previewVideos.get(key);
  if (!video) {
    video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = source;
    previewVideos.set(key, video);
  } else if (video.getAttribute('src') !== source) {
    video.src = source;
    video.load();
  }
  setPreviewLabel(video, project);
  if (video.parentElement !== element) element.appendChild(video);
  syncVideoPlayback();
}

function bindCard(key: number, element: unknown) {
  const motion = cardMotions.get(key);
  if (!motion) return;
  motion.elements = element instanceof HTMLElement ? {
    card: element,
    magnet: element.querySelector<HTMLElement>('.card-magnet'),
    layers: element.querySelectorAll<HTMLElement>('.card-visuals, .card-copy'),
  } : undefined;
  drawCard(motion);
}

function syncCards(isFirstSync = false, isRouteTransition = false) {
  if (!isMounted.value) return;

  const shouldTween = isRouteTransition || routePhase.value === 'exiting-about' || routePhase.value === 'returning-home';
  const shouldSnap = routePhase.value === 'about' || (shouldTween && matchMedia(REDUCED_MOTION_QUERY).matches);
  const routeDuration = getRouteDuration();
  const routeEasing = routePhase.value === 'returning-home' || routePhase.value === 'exiting-about'
    ? CAROUSEL_ROUTE_EASING
    : undefined;
  const stackKeys = new Set(cardStack.value.map(card => card.key));
  cardMotions.forEach((_, key) => {
    if (!stackKeys.has(key)) cardMotions.delete(key);
  });
  visitedCardKeys.forEach(key => {
    if (!stackKeys.has(key)) visitedCardKeys.delete(key);
  });
  previewVideos.forEach((video, key) => {
    if (stackKeys.has(key)) return;
    video.pause();
    video.remove();
    previewVideos.delete(key);
  });
  if (props.projects.length) visitedCardKeys.add(cursor.value);

  cardStack.value.forEach(({ key, offset }) => {
    const target = getRoutePosition(offset);
    let motion = cardMotions.get(key);
    if (!motion) {
      const isActiveCard = offset === 0;
      const isAbout = routePhase.value === 'about';
      const isIntro = isIntroPlaying.value;
      let startY = Math.sign(offset) * viewportHeight * .6;
      if (isAbout) startY = target.y;
      else if (isIntro) startY = (offset <= 0 ? -1 : 1) * viewportHeight * .92;
      else if (isActiveCard && isFirstSync) startY = 0;
      motion = {
        x: new MotionValue(isAbout ? target.x : 0),
        y: new MotionValue(startY),
        rotation: new MotionValue(isActiveCard && isIntro ? -(isMobile.value ? 93 : 98) : target.rotation),
        scale: new MotionValue(isAbout ? target.scale : isIntro ? (isActiveCard ? .8 : target.scale) : 1),
        opacity: new MotionValue(isActiveCard && !isIntro ? 1 : 0),
        magnetX: new MotionValue(0),
        magnetY: new MotionValue(0),
        magnetEnabled: false,
        magnetInRange: false,
      };
      cardMotions.set(key, motion);
    }
    if (isIntroPlaying.value) return;
    if (shouldSnap) {
      motion.x.set(target.x);
      motion.y.set(target.y);
      motion.rotation.set(target.rotation);
      motion.scale.set(target.scale);
      motion.opacity.set(target.opacity);
      return;
    }
    if (shouldTween) {
      motion.x.tween(target.x, routeDuration, routeEasing);
      motion.y.tween(target.y, routeDuration, routeEasing);
      motion.rotation.tween(target.rotation, routeDuration, routeEasing);
      motion.scale.tween(target.scale, routeDuration, routeEasing);
    } else {
      motion.x.set(0);
      motion.y.spring(target.y);
      motion.rotation.spring(target.rotation);
      motion.scale.spring(target.scale);
    }
    motion.opacity.tween(target.opacity, .3, CAROUSEL_OPACITY_EASING);
  });

  syncMagnetAvailability();
  void nextTick(() => {
    if (isMounted.value) syncVideoPlayback();
  });
}

function animateIntroStage(stage: HomeIntroSnapshot['stage']) {
  if (stage < HOME_INTRO_STAGE.stack) return;

  const showingStack = stage < HOME_INTRO_STAGE.activeCard;
  cardMotions.forEach((motion, key) => {
    const offset = key - cursor.value;
    const isActiveCard = offset === 0;
    const shiftedOffset = showingStack && offset <= 0 ? offset - 1 : offset;
    const target = getStackPosition(shiftedOffset);
    const duration = !showingStack && isActiveCard ? .82 : .72;
    const adjustment = showingStack && isActiveCard ? (isMobile.value ? 18 : 22) : 0;
    motion.y.tween(target.y + adjustment, duration);
    motion.rotation.tween(target.rotation, duration);
    motion.scale.tween(target.scale, duration);
    motion.opacity.tween(!showingStack && isActiveCard ? 1 : 0, duration);
  });
  maskOffset.tween(0, .72);
  maskOpacity.tween(1, .24, CAROUSEL_OPACITY_EASING);
  requestFrame();
}

function applyIntroSnapshot(snapshot: HomeIntroSnapshot) {
  if (routePhase.value !== 'home' && snapshot.playing) return;
  const wasPlaying = isIntroPlaying.value;
  isIntroPlaying.value = snapshot.playing;
  introStage.value = snapshot.stage;
  if (snapshot.playing) {
    animateIntroStage(snapshot.stage);
  } else if (wasPlaying) {
    const reduceMotion = matchMedia(REDUCED_MOTION_QUERY).matches;
    syncCards(false, reduceMotion);
    if (reduceMotion) {
      maskOffset.set(0);
      maskOpacity.set(1);
      draw();
    }
  }
}

function resetDrag() {
  dragPointer.id = null;
  dragPointer.captured = false;
  dragPointer.advanced = false;
  isDragging.value = false;
}

function setRoute(pathname: string) {
  if (!isMounted.value) return;
  const goingToAbout = isAboutPath(pathname);
  if ((!goingToAbout && !isHomePath(pathname)) || goingToAbout === isAboutRoute.value) return;

  window.clearTimeout(routeTimer);
  routePhase.value = goingToAbout ? 'exiting-about' : 'returning-home';
  isIntroPlaying.value = false;
  introStage.value = HOME_INTRO_STAGE.indicators;
  resetDrag();

  const seconds = matchMedia(REDUCED_MOTION_QUERY).matches ? 0 : getRouteDuration();
  if (!goingToAbout) deferMagnetAfterReturn();
  maskOffset.tween(0, seconds);
  maskOpacity.tween(1, seconds);
  syncCards(false, true);

  routeTimer = window.setTimeout(() => {
    routePhase.value = goingToAbout ? 'about' : 'home';
    syncVideoPlayback();
    syncMagnetAvailability();
  }, seconds * 1000 + 34);
}

function handleAuthorRoute(event: Event) {
  const pathname = (event as CustomEvent<{ pathname?: string }>).detail?.pathname;
  if (typeof pathname === 'string') setRoute(pathname);
}

function handlePageLoad() {
  setRoute(location.pathname);
}

function advance(offset: number, fromDrag = false) {
  if (!canInteract() || !props.projects.length) return;

  if (performance.now() < magnetResumeTime) deferMagnetAfterReturn();
  const nextCursor = cursor.value + offset;
  if (fromDrag) {
    // Switch the visible preview before the cards move past each other.
    cardMotions.forEach((motion, key) => {
      if (key !== nextCursor) motion.opacity.set(0);
    });
  }
  cursor.value = nextCursor;
}

function advanceDrag(deltaY: number) {
  const now = performance.now();
  if (now - lastDragTime < 170) return;
  advance(deltaY > 0 ? -1 : 1, true);
  dragPointer.advanced = true;
  lastDragTime = now;
}

function handlePointerDown(event: PointerEvent) {
  if (!canInteract() || (event.pointerType === 'mouse' && event.button !== 0)) return;
  dragPointer.id = event.pointerId;
  dragPointer.x = event.clientX;
  dragPointer.y = event.clientY;
  dragPointer.captured = false;
  dragPointer.advanced = false;
}

function handlePointerMove(event: PointerEvent) {
  if (!canInteract() || dragPointer.id !== event.pointerId) return;
  const deltaY = event.clientY - dragPointer.y;
  const deltaX = event.clientX - dragPointer.x;
  if (Math.abs(deltaY) <= Math.abs(deltaX) || Math.abs(deltaY) < 45) return;

  if (!dragPointer.captured) {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragPointer.captured = true;
    isDragging.value = true;
  }
  event.preventDefault();
  advanceDrag(deltaY);
  dragPointer.x = event.clientX;
  dragPointer.y = event.clientY;
}

function handlePointerEnd(event: PointerEvent) {
  if (dragPointer.id !== event.pointerId) return;
  const target = event.currentTarget as HTMLElement;
  if (dragPointer.captured && target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  if (canInteract() && !dragPointer.advanced) {
    const deltaY = event.clientY - dragPointer.y;
    const deltaX = event.clientX - dragPointer.x;
    if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) >= 30) advanceDrag(deltaY);
  }
  resetDrag();
}

function handleWheel(event: WheelEvent) {
  if (!isHomePath(location.pathname)) return;
  event.preventDefault();
  if (!canInteract()) return;
  const delta = Math.abs(event.deltaY);
  const now = performance.now();
  if (delta < 20 || now < nextWheelTime) return;
  nextWheelTime = now + Math.max(30, 165 - delta);
  advance(event.deltaY > 0 ? -1 : 1);
}

function handleKeyDown(event: KeyboardEvent) {
  if (!canInteract() || !['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(event.key)) return;
  if (event.repeat) {
    const now = performance.now();
    if (now - lastKeyRepeatTime < 50) return;
    lastKeyRepeatTime = now;
  }
  advance(event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? 1 : -1);
}

function measureViewport() {
  viewportHeight = window.innerHeight;
  isMobile.value = window.innerWidth <= MOBILE_MAX_WIDTH;
}

function handleResize() {
  measureViewport();
  syncCards();
}

watch(cursor, value => {
  window.__gabrielCarouselCursor = value;
  syncCards();
}, { flush: 'sync' });
watch([isMobile, isIntroPlaying, isDragging], syncMagnetAvailability, { flush: 'sync' });
watch(language, () => {
  cardStack.value.forEach(({ key, project }) => {
    const video = previewVideos.get(key);
    if (video) setPreviewLabel(video, project);
  });
});

onMounted(() => {
  measureViewport();
  const savedCursor = window.__gabrielCarouselCursor;
  if (savedCursor !== undefined) {
    deferMagnetAfterReturn();
    cursor.value = savedCursor;
  }
  const snapshot = getHomeIntroSnapshot();
  isIntroPlaying.value = snapshot.playing;
  introStage.value = snapshot.stage;
  if (isAboutPath(location.pathname)) {
    routePhase.value = 'about';
    isIntroPlaying.value = false;
    introStage.value = HOME_INTRO_STAGE.indicators;
  }
  isMounted.value = true;
  maskOffset.set(isIntroPlaying.value ? viewportHeight * .6 : 0);
  maskOpacity.set(isIntroPlaying.value ? 0 : 1);
  syncCards(true, savedCursor !== undefined);

  window.addEventListener('wheel', handleWheel, { passive: false });
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('resize', handleResize);
  window.addEventListener('mousemove', handleMagnetMove);
  document.documentElement.addEventListener('mouseleave', handleMagnetLeave);
  window.addEventListener('gabriel:author-route', handleAuthorRoute);
  document.addEventListener('astro:page-load', handlePageLoad);

  unsubscribeIntro = subscribeHomeIntro(applyIntroSnapshot);
});

onUnmounted(() => {
  isMounted.value = false;
  unsubscribeIntro?.();
  cancelAnimationFrame(frameId);
  window.clearTimeout(magnetResumeTimer);
  window.clearTimeout(routeTimer);
  window.removeEventListener('wheel', handleWheel);
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('mousemove', handleMagnetMove);
  document.documentElement.removeEventListener('mouseleave', handleMagnetLeave);
  window.removeEventListener('gabriel:author-route', handleAuthorRoute);
  document.removeEventListener('astro:page-load', handlePageLoad);
  previewVideos.forEach(video => {
    video.pause();
    video.remove();
  });
});
</script>

<template>
  <section
    class="project-slider"
    :aria-label="t('项目轮播')"
    :data-intro-stage="introStage"
    :data-intro-playing="isIntroPlaying"
    :data-route-phase="routePhase"
    :data-stack-pending="isIntroPlaying && introStage < HOME_INTRO_STAGE.stack ? '' : undefined"
    :aria-hidden="isAboutRoute"
  >
    <div
      class="cards"
      :class="{ dragging: isDragging }"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="handlePointerEnd"
      @pointercancel="handlePointerEnd"
      @pointerleave="handlePointerEnd"
    >
      <div
        v-for="card in cardStack"
        :key="card.key"
        :ref="element => bindCard(card.key, element)"
        class="project-card"
        :class="{ current: card.offset === 0 }"
        :data-card-offset="card.offset"
      >
        <div class="card-magnet">
          <div class="card-media">
            <div class="card-visuals">
              <div
                v-if="(!isIntroPlaying || introStage >= HOME_INTRO_STAGE.heading) && visitedCardKeys.has(card.key)"
                :ref="element => bindVideoSlot(card.key, card.project, element)"
                class="card-video-slot"
              />
            </div>
            <div class="card-copy"><strong>{{ card.project.title }}</strong></div>
          </div>
        </div>
      </div>
    </div>
    <div ref="topMask" class="carousel-mask carousel-mask-top" aria-hidden="true" />
    <div ref="bottomMask" class="carousel-mask carousel-mask-bottom" aria-hidden="true" />
  </section>
  <div
    v-if="isMounted"
    class="carousel-dots"
    :class="{ 'intro-visible': introStage >= HOME_INTRO_STAGE.indicators && !isAboutRoute }"
    role="img"
    :aria-label="`${t('项目')} ${activeProjectIndex + 1} ${t('共')} ${props.projects.length}`"
  >
    <span
      v-for="(_, index) in props.projects"
      :key="index"
      :class="{ active: index === props.projects.length - 1 - activeProjectIndex }"
    />
  </div>
</template>

<style scoped>
.project-slider { animation: none !important; }
.project-slider[data-route-phase="about"] { visibility: hidden; pointer-events: none; }
@media (scripting: enabled) {
  .project-slider[data-stack-pending] { visibility: hidden; pointer-events: none; }
}
.cards { perspective: 1500px; transform-style: preserve-3d; touch-action: manipulation; user-select: none; }
@media (max-width: 768px), (pointer: coarse) {
  .project-slider[data-route-phase="home"] .cards { touch-action: pan-x pinch-zoom; }
}
.project-card { translate: 0 -50%; transform-style: preserve-3d; transform-origin: center center; border-radius: 32px; opacity: 1; background: transparent; overflow: visible; animation: none !important; transition: none !important; filter: none !important; }
.card-magnet { position: relative; width: 100%; height: 100%; border-radius: inherit; overflow: hidden; background: #eaeaea; transform-style: preserve-3d; }
.card-media { border-radius: inherit; background: #eaeaea; }
.card-visuals { position: absolute; inset: 0; border-radius: inherit; transform: translateZ(0); backface-visibility: hidden; }
.card-video-slot { width: 100%; height: 100%; }
.card-video-slot :deep(video) { display: block; width: 100%; height: 100%; object-fit: cover; opacity: 1 !important; mix-blend-mode: normal; transform: none !important; animation: none !important; transition: none !important; filter: none !important; }
.project-card .card-copy { left: 3rem; bottom: 3rem; color: #fff; mix-blend-mode: exclusion; text-shadow: none; }
.project-card .card-copy strong { font-size: 1.6rem; font-weight: 400; line-height: 1; letter-spacing: 0; }
.carousel-mask { position: absolute; left: 0; width: 100%; height: 8rem; z-index: 50; pointer-events: none; }
.carousel-mask-top { top: 0; background: linear-gradient(to bottom, var(--paper), transparent); }
.carousel-mask-bottom { bottom: 0; background: linear-gradient(to top, var(--paper), transparent); }
.carousel-dots { position: fixed; right: 8.1rem; top: 50%; transform: translateY(-50%); display: grid; gap: .8rem; z-index: 20; opacity: 0; animation: none !important; transition: opacity .35s cubic-bezier(.215,.61,.355,1); pointer-events: none; }
.carousel-dots.intro-visible { opacity: 1; }
.carousel-dots span { width: 3px; height: 3px; border-radius: 50%; background: #1a1a1a; opacity: .2; transition: opacity .25s ease-out; }
.carousel-dots span.active { opacity: 1; }
@media (max-width: 768px) {
  .carousel-dots { right: 2.5rem; }
  .project-card .card-copy strong { font-size: 1.4rem; }
}
</style>

