<script lang="ts">
let savedCarouselCursor: number | undefined;
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { getProjectVideoSource, PROJECTS, projectIndexForPath, wrapProjectIndex } from '../data/projects';
import { AUTHOR_ROUTE_CHANGE_EVENT } from '../lib/author-route-event';
import { CARD_MAGNET, CAROUSEL_OPACITY_EASING, CAROUSEL_ROUTE_EASING, getCardMagneticTarget, MotionValue } from '../lib/carousel-motion';
import { getPreloadedPreviewUrl } from '../lib/home-assets';
import { getHomeIntroSnapshot, HOME_INTRO_STAGE, subscribeHomeIntro, type HomeIntroSnapshot } from '../lib/home-intro';
import { useLanguage } from '../lib/language';
import { isAboutPath, isHomePath, localizedPath, type Language } from '../lib/locale';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../lib/media-queries';

type CardMotion = {
  x: MotionValue;
  y: MotionValue;
  rotation: MotionValue;
  scale: MotionValue;
  opacity: MotionValue;
  magnetX: MotionValue;
  magnetY: MotionValue;
  isMagnetEnabled: boolean;
  isPointerInMagnetRange: boolean;
  elements?: {
    card: HTMLElement;
    magnet: HTMLElement | null;
    layers: NodeListOf<HTMLElement>;
  };
};

type CarouselRoutePhase = 'home' | 'exiting-about' | 'about' | 'returning-home';

const STACK_RADIUS = 3;
const MAGNET_RESUME_DELAY_MS = 1250;
const ROUTE_SETTLE_DELAY_MS = 34;
const DRAG_MOVE_THRESHOLD_PX = 45;
const DRAG_END_THRESHOLD_PX = 30;
const DRAG_REPEAT_DELAY_MS = 170;
const KEY_REPEAT_DELAY_MS = 50;
const MIN_WHEEL_DELTA = 20;
const MIN_WHEEL_COOLDOWN_MS = 30;
const WHEEL_COOLDOWN_MS = 165;

const props = defineProps<{ initialLanguage: Language; startsOnAbout: boolean }>();
const { language, t } = useLanguage(props.initialLanguage);
const initialIntro = getHomeIntroSnapshot();
const isIntroPlaying = ref(initialIntro.playing);
const introStage = ref(initialIntro.stage);
const carouselCursor = ref(0);
// Keep the center DOM node captured by the browser while restoring the cursor after hydration.
let initialCursor = 0;
const isDragging = ref(false);
const isMobile = ref(false);
const isMounted = ref(false);
const routePhase = ref<CarouselRoutePhase>(props.startsOnAbout ? 'about' : 'home');

const visitedCardKeys = reactive(new Set<number>());
const activeProjectIndex = computed(() => wrapProjectIndex(carouselCursor.value));
const isAboutRoute = computed(() => routePhase.value === 'exiting-about' || routePhase.value === 'about');
// Absolute keys retain all overlapping cards when the cursor wraps around the project list.
const cardStack = computed(() => Array.from({ length: STACK_RADIUS * 2 + 1 }, (_, stackIndex) => {
  const offset = stackIndex - STACK_RADIUS;
  const key = carouselCursor.value + offset;
  return { key, offset, project: PROJECTS[wrapProjectIndex(key)] };
}));

const cardMotions = new Map<number, CardMotion>();
const previewVideos = new Map<number, HTMLVideoElement>();
const topMask = ref<HTMLElement>();
const bottomMask = ref<HTMLElement>();
const maskOffset = new MotionValue(0);
const maskOpacity = new MotionValue(1);

let viewportHeightPx = 0;
let animationFrameId = 0;
let lastFrameTimeMs = 0;
let nextWheelTimeMs = 0;
let lastKeyRepeatTimeMs = 0;
let lastDragTimeMs = 0;
let magnetResumeTimeMs = 0;
let magnetResumeTimer = 0;
let routeTimer = 0;
let unsubscribeIntro: (() => void) | undefined;
const dragPointer = { id: null as number | null, x: 0, y: 0, isCaptured: false, hasAdvanced: false };
// A browser may dispatch click after pointerup, once resetDrag has already run.
let suppressClick = false;

function canInteract() {
  return isMounted.value && !isIntroPlaying.value && routePhase.value === 'home' && isHomePath(location.pathname);
}

function getRouteDurationSeconds() {
  if (routePhase.value === 'returning-home') return isMobile.value ? .5 : .65;
  if (routePhase.value === 'exiting-about') return isMobile.value ? .42 : .52;
  return isMobile.value ? .8 : 1.2;
}

function getStackPosition(offset: number) {
  if (offset === 0) return { y: 0, rotation: 0, scale: 1 };

  const direction = Math.sign(offset);
  const distancePx = viewportHeightPx * (isMobile.value ? .37 : .4) + (Math.abs(offset) - 1) * (isMobile.value ? 43 : 35);
  return { y: direction * distancePx, rotation: direction * (isMobile.value ? 93 : 98), scale: isMobile.value ? .76 : .8 };
}

function getRoutePosition(offset: number) {
  const position = getStackPosition(offset);
  if (isAboutRoute.value) {
    if (offset === 0) return { ...position, x: Math.max(window.innerWidth * .6, 420), opacity: 1 };
    return { ...position, x: 0, y: Math.sign(offset) * viewportHeightPx * .6, opacity: 0 };
  }
  return { ...position, x: 0, opacity: offset === 0 ? 1 : 0 };
}

function drawCard({ elements, x, y, scale, rotation, opacity, magnetX, magnetY }: CardMotion, deltaSeconds?: number) {
  // A direct sync paints all properties. Frames only paint moving groups, including their last step.
  if (deltaSeconds === undefined || x.isMoving || y.isMoving || scale.isMoving || rotation.isMoving) {
    if (deltaSeconds !== undefined) {
      x.step(deltaSeconds);
      y.step(deltaSeconds);
      scale.step(deltaSeconds);
      rotation.step(deltaSeconds);
    }
    if (elements) elements.card.style.transform = `translateX(${x.value}px) translateY(${y.value}px) scale(${scale.value}) rotateX(${rotation.value}deg)`;
  }
  if (deltaSeconds === undefined || magnetX.isMoving || magnetY.isMoving) {
    if (deltaSeconds !== undefined) {
      magnetX.step(deltaSeconds);
      magnetY.step(deltaSeconds);
    }
    if (elements?.magnet) elements.magnet.style.transform = `translateX(${magnetX.value}px) translateY(${magnetY.value}px)`;
  }
  if (deltaSeconds === undefined || opacity.isMoving) {
    if (deltaSeconds !== undefined) opacity.step(deltaSeconds);
    elements?.layers.forEach(layer => { layer.style.opacity = String(opacity.value); });
  }
  return x.isMoving || y.isMoving || scale.isMoving || rotation.isMoving || opacity.isMoving || magnetX.isMoving || magnetY.isMoving;
}

function drawMasks() {
  drawMask(topMask.value, -maskOffset.value);
  drawMask(bottomMask.value, maskOffset.value);
}

function drawMask(mask: HTMLElement | undefined, offsetPx: number) {
  if (!mask) return;
  mask.style.transform = `translateY(${offsetPx}px)`;
  mask.style.opacity = String(maskOpacity.value);
}

function renderFrame(nowMs: number) {
  const deltaSeconds = (nowMs - lastFrameTimeMs) / 1000;
  lastFrameTimeMs = nowMs;
  animationFrameId = 0;
  let isAnimating = false;
  cardMotions.forEach(motion => {
    if (drawCard(motion, deltaSeconds)) isAnimating = true;
  });
  if (maskOffset.isMoving || maskOpacity.isMoving) {
    maskOffset.step(deltaSeconds);
    maskOpacity.step(deltaSeconds);
    drawMasks();
  }
  if (isAnimating || maskOffset.isMoving || maskOpacity.isMoving) animationFrameId = requestAnimationFrame(renderFrame);
}

function requestAnimationFrameIfIdle() {
  if (animationFrameId) return;
  lastFrameTimeMs = performance.now();
  animationFrameId = requestAnimationFrame(renderFrame);
}

function releaseMagnet(motion: CardMotion, isDisabling = false) {
  motion.isPointerInMagnetRange = false;
  if (isDisabling && Math.hypot(motion.magnetX.value, motion.magnetY.value) <= .5) {
    motion.magnetX.set(0);
    motion.magnetY.set(0);
    drawCard(motion);
    return;
  }
  motion.magnetX.spring(0, CARD_MAGNET.releaseSpring, true);
  motion.magnetY.spring(0, CARD_MAGNET.releaseSpring, true);
}

function syncMagnetAvailability() {
  const canUseMagnet = canInteract() && !isMobile.value && !isDragging.value && performance.now() >= magnetResumeTimeMs;
  cardMotions.forEach((motion, key) => {
    const shouldEnableMagnet = canUseMagnet && key === carouselCursor.value;
    if (motion.isMagnetEnabled && !shouldEnableMagnet) releaseMagnet(motion, true);
    motion.isMagnetEnabled = shouldEnableMagnet;
  });
  requestAnimationFrameIfIdle();
}

function handleMagnetMove(event: MouseEvent) {
  const motion = cardMotions.get(carouselCursor.value);
  const magnet = motion?.elements?.magnet;
  if (!motion?.isMagnetEnabled || !magnet) return;

  // Measure the rendered position so the offset includes the current animation.
  const bounds = magnet.getBoundingClientRect();
  const target = getCardMagneticTarget(event.clientX - bounds.left - bounds.width / 2, event.clientY - bounds.top - bounds.height / 2);
  if (target) {
    motion.magnetX.spring(target.x, CARD_MAGNET.spring, true);
    motion.magnetY.spring(target.y, CARD_MAGNET.spring, true);
    motion.isPointerInMagnetRange = true;
  } else if (motion.isPointerInMagnetRange) {
    releaseMagnet(motion);
  } else return;
  requestAnimationFrameIfIdle();
}

function handleMagnetLeave() {
  cardMotions.forEach(motion => {
    if (motion.isPointerInMagnetRange) releaseMagnet(motion);
  });
  requestAnimationFrameIfIdle();
}

function deferMagnetAfterReturn() {
  magnetResumeTimeMs = performance.now() + MAGNET_RESUME_DELAY_MS;
  window.clearTimeout(magnetResumeTimer);
  magnetResumeTimer = window.setTimeout(() => {
    magnetResumeTimeMs = 0;
    syncMagnetAvailability();
  }, MAGNET_RESUME_DELAY_MS);
}

function syncPreviewPlayback(video: HTMLVideoElement, key: number) {
  if (key === carouselCursor.value && routePhase.value !== 'about') {
    if (video.paused) void video.play().catch(() => {});
  } else if (!video.paused) {
    video.pause();
  }
}

function syncAllPreviewPlayback() {
  previewVideos.forEach(syncPreviewPlayback);
}

function removePreview(video: HTMLVideoElement) {
  video.pause();
  video.remove();
}

function bindVideoSlot(key: number, project: typeof PROJECTS[number], element: unknown) {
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
  video.setAttribute('aria-label', `${t(project.title)} ${t('预览')}`);
  if (video.parentElement !== element) element.appendChild(video);
  syncPreviewPlayback(video, key);
}

function bindCard(key: number, element: unknown) {
  const motion = cardMotions.get(key);
  if (!motion || motion.elements?.card === element) return;
  motion.elements = element instanceof HTMLElement ? {
    card: element,
    magnet: element.querySelector<HTMLElement>('.card-magnet'),
    layers: element.querySelectorAll<HTMLElement>('.card-visuals, .card-copy'),
  } : undefined;
  drawCard(motion);
}

function syncCards(motionMode?: 'tween' | 'snap') {
  if (!isMounted.value) return;

  const isRouteTransition = routePhase.value === 'exiting-about' || routePhase.value === 'returning-home';
  const shouldTween = isRouteTransition || motionMode === 'tween';
  const shouldSnap = motionMode === 'snap' || routePhase.value === 'about'
    || (shouldTween && matchMedia(REDUCED_MOTION_QUERY).matches);
  const routeDurationSeconds = getRouteDurationSeconds();
  const routeEasing = isRouteTransition ? CAROUSEL_ROUTE_EASING : undefined;
  cardMotions.forEach((_, key) => {
    if (Math.abs(key - carouselCursor.value) <= STACK_RADIUS) return;

    cardMotions.delete(key);
    visitedCardKeys.delete(key);
    const preview = previewVideos.get(key);
    if (preview) {
      removePreview(preview);
      previewVideos.delete(key);
    }
  });
  visitedCardKeys.add(carouselCursor.value);

  cardStack.value.forEach(({ key, offset }) => {
    const target = getRoutePosition(offset);
    let motion = cardMotions.get(key);
    if (!motion) {
      const isActiveCard = offset === 0;
      const isAbout = routePhase.value === 'about';
      const isIntro = isIntroPlaying.value;
      let startY = Math.sign(offset) * viewportHeightPx * .6;
      if (isAbout) startY = target.y;
      else if (isIntro) startY = (offset <= 0 ? -1 : 1) * viewportHeightPx * .92;
      motion = {
        x: new MotionValue(isAbout ? target.x : 0),
        y: new MotionValue(startY),
        rotation: new MotionValue(isActiveCard && isIntro ? -(isMobile.value ? 93 : 98) : target.rotation),
        scale: new MotionValue(isAbout ? target.scale : isIntro ? (isActiveCard ? .8 : target.scale) : 1),
        opacity: new MotionValue(isActiveCard && !isIntro ? 1 : 0),
        magnetX: new MotionValue(0),
        magnetY: new MotionValue(0),
        isMagnetEnabled: false,
        isPointerInMagnetRange: false,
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
      motion.x.tween(target.x, routeDurationSeconds, routeEasing);
      motion.y.tween(target.y, routeDurationSeconds, routeEasing);
      motion.rotation.tween(target.rotation, routeDurationSeconds, routeEasing);
      motion.scale.tween(target.scale, routeDurationSeconds, routeEasing);
    } else {
      motion.x.set(0);
      motion.y.spring(target.y);
      motion.rotation.spring(target.rotation);
      motion.scale.spring(target.scale);
    }
    motion.opacity.tween(target.opacity, .3, CAROUSEL_OPACITY_EASING);
  });

  cardMotions.forEach(motion => drawCard(motion));
  drawMasks();
  syncMagnetAvailability();
  void nextTick(() => {
    if (isMounted.value) syncAllPreviewPlayback();
  });
}

function animateIntroStage(stage: HomeIntroSnapshot['stage']) {
  if (stage < HOME_INTRO_STAGE.stack) return;

  const isShowingStack = stage < HOME_INTRO_STAGE.activeCard;
  cardMotions.forEach((motion, key) => {
    const offset = key - carouselCursor.value;
    const isActiveCard = offset === 0;
    const shiftedOffset = isShowingStack && offset <= 0 ? offset - 1 : offset;
    const target = getStackPosition(shiftedOffset);
    const durationSeconds = !isShowingStack && isActiveCard ? .82 : .72;
    const adjustmentPx = isShowingStack && isActiveCard ? (isMobile.value ? 18 : 22) : 0;
    motion.y.tween(target.y + adjustmentPx, durationSeconds);
    motion.rotation.tween(target.rotation, durationSeconds);
    motion.scale.tween(target.scale, durationSeconds);
    motion.opacity.tween(!isShowingStack && isActiveCard ? 1 : 0, durationSeconds);
  });
  maskOffset.tween(0, .72);
  maskOpacity.tween(1, .24, CAROUSEL_OPACITY_EASING);
  requestAnimationFrameIfIdle();
}

function applyIntroSnapshot(snapshot: HomeIntroSnapshot) {
  if (routePhase.value !== 'home' && snapshot.playing) return;
  const wasPlaying = isIntroPlaying.value;
  isIntroPlaying.value = snapshot.playing;
  introStage.value = snapshot.stage;
  if (snapshot.playing) {
    animateIntroStage(snapshot.stage);
  } else if (wasPlaying) {
    const prefersReducedMotion = matchMedia(REDUCED_MOTION_QUERY).matches;
    syncCards(prefersReducedMotion ? 'snap' : undefined);
    if (prefersReducedMotion) {
      maskOffset.set(0);
      maskOpacity.set(1);
      drawMasks();
    }
  }
}

function resetDrag() {
  dragPointer.id = null;
  dragPointer.isCaptured = false;
  dragPointer.hasAdvanced = false;
  isDragging.value = false;
}

function syncRoute(pathname: string) {
  if (!isMounted.value) return;
  const isGoingToAbout = isAboutPath(pathname);
  if ((!isGoingToAbout && !isHomePath(pathname)) || isGoingToAbout === isAboutRoute.value) return;

  window.clearTimeout(routeTimer);
  routePhase.value = isGoingToAbout ? 'exiting-about' : 'returning-home';
  isIntroPlaying.value = false;
  introStage.value = HOME_INTRO_STAGE.indicators;
  resetDrag();

  const durationSeconds = matchMedia(REDUCED_MOTION_QUERY).matches ? 0 : getRouteDurationSeconds();
  if (!isGoingToAbout) deferMagnetAfterReturn();
  maskOffset.tween(0, durationSeconds);
  maskOpacity.tween(1, durationSeconds);
  syncCards();

  routeTimer = window.setTimeout(() => {
    routePhase.value = isGoingToAbout ? 'about' : 'home';
    syncAllPreviewPlayback();
    syncMagnetAvailability();
  }, durationSeconds * 1000 + ROUTE_SETTLE_DELAY_MS);
}

function handleAuthorRoute(event: WindowEventMap[typeof AUTHOR_ROUTE_CHANGE_EVENT]) {
  syncRoute(event.detail.pathname);
}

function handlePageLoad() {
  syncRoute(location.pathname);
}

function advanceCarousel(offset: number, fromDrag = false) {
  if (!canInteract()) return;

  if (performance.now() < magnetResumeTimeMs) deferMagnetAfterReturn();
  const nextCursor = carouselCursor.value + offset;
  if (fromDrag) {
    // Switch the visible preview before the cards move past each other.
    cardMotions.forEach((motion, key) => {
      if (key !== nextCursor) motion.opacity.set(0);
    });
  }
  carouselCursor.value = nextCursor;
}

function advanceDrag(deltaY: number) {
  const nowMs = performance.now();
  if (nowMs - lastDragTimeMs < DRAG_REPEAT_DELAY_MS) return;
  advanceCarousel(deltaY > 0 ? -1 : 1, true);
  dragPointer.hasAdvanced = true;
  lastDragTimeMs = nowMs;
}

function handlePointerDown(event: PointerEvent) {
  if (!canInteract() || (event.pointerType === 'mouse' && event.button !== 0)) return;
  suppressClick = false;
  dragPointer.id = event.pointerId;
  dragPointer.x = event.clientX;
  dragPointer.y = event.clientY;
  dragPointer.isCaptured = false;
  dragPointer.hasAdvanced = false;
}

function getVerticalDragDistance(event: PointerEvent, thresholdPx: number) {
  const deltaY = event.clientY - dragPointer.y;
  const deltaX = event.clientX - dragPointer.x;
  return Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) >= thresholdPx ? deltaY : null;
}

function handlePointerMove(event: PointerEvent) {
  if (!canInteract() || dragPointer.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - dragPointer.x, event.clientY - dragPointer.y) > 9) suppressClick = true;
  const deltaY = getVerticalDragDistance(event, DRAG_MOVE_THRESHOLD_PX);
  if (deltaY === null) return;

  if (!dragPointer.isCaptured) {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragPointer.isCaptured = true;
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
  if (dragPointer.isCaptured && target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  if (canInteract() && !dragPointer.hasAdvanced) {
    const deltaY = getVerticalDragDistance(event, DRAG_END_THRESHOLD_PX);
    if (deltaY !== null) advanceDrag(deltaY);
  }
  suppressClick ||= dragPointer.hasAdvanced || event.type === 'pointercancel';
  resetDrag();
}

function handleCardClick(event: MouseEvent) {
  if (!canInteract() || (event.detail > 0 && suppressClick)) event.preventDefault();
}

function handleWheel(event: WheelEvent) {
  if (!isHomePath(location.pathname)) return;
  event.preventDefault();
  if (!canInteract()) return;
  const delta = Math.abs(event.deltaY);
  const nowMs = performance.now();
  if (delta < MIN_WHEEL_DELTA || nowMs < nextWheelTimeMs) return;
  nextWheelTimeMs = nowMs + Math.max(MIN_WHEEL_COOLDOWN_MS, WHEEL_COOLDOWN_MS - delta);
  advanceCarousel(event.deltaY > 0 ? -1 : 1);
}

function handleKeyDown(event: KeyboardEvent) {
  if (!canInteract() || !['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(event.key)) return;
  if (event.repeat) {
    const nowMs = performance.now();
    if (nowMs - lastKeyRepeatTimeMs < KEY_REPEAT_DELAY_MS) return;
    lastKeyRepeatTimeMs = nowMs;
  }
  const focusedCard = document.activeElement?.matches('.project-card .card-magnet');
  advanceCarousel(event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? 1 : -1);
  if (focusedCard) nextTick(() => document.querySelector<HTMLElement>('.project-card.current .card-magnet')?.focus({ preventScroll: true }));
}

function measureViewport() {
  viewportHeightPx = window.innerHeight;
  isMobile.value = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}

function handleResize() {
  measureViewport();
  syncCards();
}

watch(carouselCursor, value => {
  savedCarouselCursor = value;
  syncCards();
}, { flush: 'sync' });
watch([isMobile, isIntroPlaying, isDragging], syncMagnetAvailability, { flush: 'sync' });

onMounted(() => {
  measureViewport();
  const returnIndex = projectIndexForPath(document.body.dataset.returnSection);
  if (returnIndex >= 0 || savedCarouselCursor !== undefined) {
    deferMagnetAfterReturn();
    initialCursor = returnIndex >= 0 ? returnIndex : savedCarouselCursor ?? 0;
    carouselCursor.value = initialCursor;
    savedCarouselCursor = initialCursor;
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
  maskOffset.set(isIntroPlaying.value ? viewportHeightPx * .6 : 0);
  maskOpacity.set(isIntroPlaying.value ? 0 : 1);
  syncCards(returnIndex >= 0 ? 'snap' : savedCarouselCursor === undefined ? undefined : 'tween');

  window.addEventListener('wheel', handleWheel, { passive: false });
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('resize', handleResize);
  window.addEventListener('mousemove', handleMagnetMove);
  document.documentElement.addEventListener('mouseleave', handleMagnetLeave);
  window.addEventListener(AUTHOR_ROUTE_CHANGE_EVENT, handleAuthorRoute);
  document.addEventListener('astro:page-load', handlePageLoad);

  unsubscribeIntro = subscribeHomeIntro(applyIntroSnapshot);
});

onUnmounted(() => {
  isMounted.value = false;
  unsubscribeIntro?.();
  cancelAnimationFrame(animationFrameId);
  window.clearTimeout(magnetResumeTimer);
  window.clearTimeout(routeTimer);
  window.removeEventListener('wheel', handleWheel);
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('mousemove', handleMagnetMove);
  document.documentElement.removeEventListener('mouseleave', handleMagnetLeave);
  window.removeEventListener(AUTHOR_ROUTE_CHANGE_EVENT, handleAuthorRoute);
  document.removeEventListener('astro:page-load', handlePageLoad);
  previewVideos.forEach(removePreview);
});
</script>

<template>
  <section
    class="project-slider"
    :aria-label="t('栏目轮播')"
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
        :key="card.key - initialCursor"
        :ref="element => bindCard(card.key, element)"
        class="project-card"
        :class="{ current: card.offset === 0 }"
      >
        <a
          class="card-magnet"
          :href="card.offset === 0 && !isAboutRoute ? localizedPath(card.project.path, language) : undefined"
          :aria-label="t(card.project.title)"
          :aria-hidden="card.offset !== 0"
          :tabindex="isMounted && card.offset === 0 && !isIntroPlaying && !isAboutRoute ? 0 : -1"
          draggable="false"
          @click="handleCardClick"
        >
          <div class="card-media">
            <div class="card-visuals">
              <div
                v-if="(!isIntroPlaying || introStage >= HOME_INTRO_STAGE.heading) && visitedCardKeys.has(card.key)"
                :ref="element => bindVideoSlot(card.key, card.project, element)"
                class="card-video-slot"
              />
            </div>
            <div class="card-copy"><strong>{{ t(card.project.title) }}</strong></div>
          </div>
        </a>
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
    :aria-label="`${t('栏目')} ${activeProjectIndex + 1} ${t('共')} ${PROJECTS.length}`"
  >
    <span
      v-for="(_, index) in PROJECTS"
      :key="index"
      :class="{ active: index === PROJECTS.length - 1 - activeProjectIndex }"
    />
  </div>
</template>

<style scoped>
.project-slider[data-route-phase="about"] { visibility: hidden; pointer-events: none; }
@media (scripting: enabled) {
  .project-slider[data-stack-pending] { visibility: hidden; pointer-events: none; }
}
.cards { perspective: 1500px; transform-style: preserve-3d; touch-action: manipulation; user-select: none; }
@media (max-width: 768px), (pointer: coarse) {
  .project-slider[data-route-phase="home"] .cards { touch-action: pan-x pinch-zoom; }
}
.project-card { translate: 0 -50%; transform-style: preserve-3d; border-radius: 32px; }
.card-magnet { display: block; position: relative; width: 100%; height: 100%; border-radius: inherit; overflow: hidden; background: #eaeaea; transform-style: preserve-3d; }
.card-magnet:focus-visible { outline: 2px solid var(--ink); outline-offset: 5px; }
.project-card:not(.current) .card-magnet, .dragging .card-magnet { pointer-events: none; }
.card-media { border-radius: inherit; background: #eaeaea; }
.card-visuals { position: absolute; inset: 0; border-radius: inherit; transform: translateZ(0); backface-visibility: hidden; }
.card-video-slot { width: 100%; height: 100%; }
.card-video-slot :deep(video) { display: block; width: 100%; height: 100%; object-fit: cover; }
.project-card .card-copy { left: 3rem; bottom: 3rem; color: #fff; mix-blend-mode: exclusion; }
.project-card .card-copy strong { font-size: 1.6rem; font-weight: 400; line-height: 1; letter-spacing: 0; }
.carousel-mask { position: absolute; left: 0; width: 100%; height: 8rem; z-index: 50; pointer-events: none; }
.carousel-mask-top { top: 0; background: linear-gradient(to bottom, var(--paper), transparent); }
.carousel-mask-bottom { bottom: 0; background: linear-gradient(to top, var(--paper), transparent); }
.carousel-dots { position: fixed; right: 8.1rem; top: 50%; transform: translateY(-50%); display: grid; gap: .8rem; z-index: 20; opacity: 0; transition: opacity .35s cubic-bezier(.215,.61,.355,1); pointer-events: none; }
.carousel-dots.intro-visible { opacity: 1; }
.carousel-dots span { width: 3px; height: 3px; border-radius: 50%; background: #1a1a1a; opacity: .2; transition: opacity .25s ease-out; }
.carousel-dots span.active { opacity: 1; }
@media (max-width: 768px) {
  .carousel-dots { right: 2.5rem; }
  .project-card .card-copy strong { font-size: 1.4rem; }
}
</style>
