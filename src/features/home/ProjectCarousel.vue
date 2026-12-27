<script lang="ts">
let savedCursor: number | undefined;
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { PROJECTS, projectIndex, type ProjectPath } from '../../data/projects';
import { onAuthorRoute } from '../../lib/route-motion';
import { CARD_MAGNET, CAROUSEL_OPACITY_EASING, CAROUSEL_ROUTE_EASING, getCardMagneticTarget, MotionValue } from './carousel-motion';
import { getIntro, INTRO_STAGE, onIntro, type IntroState } from './intro';
import { useLocale } from '../../lib/i18n';
import { isAboutPath, isHomePath, localPath, type Locale } from '../../lib/locale';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../../lib/media-queries';
import ProjectCover from './ProjectCover.vue';

type CardMotion = {
  x: MotionValue;
  y: MotionValue;
  rotation: MotionValue;
  scale: MotionValue;
  opacity: MotionValue;
  magnetX: MotionValue;
  magnetY: MotionValue;
  isMagnetEnabled: boolean;
  inMagnetRange: boolean;
  elements?: {
    card: HTMLElement;
    magnet: HTMLElement | null;
    layers: NodeListOf<HTMLElement>;
  };
};

type RoutePhase = 'home' | 'exiting-about' | 'about' | 'returning-home';

const STACK_RADIUS = 3;
const wrapIndex = (index: number) => ((index % PROJECTS.length) + PROJECTS.length) % PROJECTS.length;
const MAGNET_RESUME_DELAY_MS = 1250;
const ROUTE_SETTLE_DELAY_MS = 34;
const DRAG_MOVE_THRESHOLD_PX = 45;
const DRAG_END_THRESHOLD_PX = 30;
const DRAG_REPEAT_DELAY_MS = 170;
const KEY_REPEAT_DELAY_MS = 50;
const MIN_WHEEL_DELTA = 20;
const MIN_WHEEL_COOLDOWN_MS = 30;
const WHEEL_COOLDOWN_MS = 165;

const props = defineProps<{ initialLocale: Locale; startsOnAbout: boolean; covers: Record<ProjectPath, string> }>();
const { locale, t } = useLocale(props.initialLocale);
const initialIntro = getIntro();
const isIntroPlaying = ref(initialIntro.playing);
const introStage = ref(initialIntro.stage);
const cursor = ref(0);
// Keep the center DOM node captured by the browser while restoring the cursor after hydration.
let initialCursor = 0;
const isDragging = ref(false);
const isMobile = ref(false);
const isMounted = ref(false);
const routePhase = ref<RoutePhase>(props.startsOnAbout ? 'about' : 'home');

const activeIndex = computed(() => wrapIndex(cursor.value));
const isAboutRoute = computed(() => routePhase.value === 'exiting-about' || routePhase.value === 'about');
// Absolute keys retain all overlapping cards when the cursor wraps around the project list.
const cardStack = computed(() => Array.from({ length: STACK_RADIUS * 2 + 1 }, (_, stackIndex) => {
  const offset = stackIndex - STACK_RADIUS;
  const key = cursor.value + offset;
  return { key, offset, project: PROJECTS[wrapIndex(key)] };
}));

const cardMotions = new Map<number, CardMotion>();
const topMask = ref<HTMLElement>();
const bottomMask = ref<HTMLElement>();
const maskOffset = new MotionValue(0);
const maskOpacity = new MotionValue(1);

let viewHeight = 0;
let frameId = 0;
let lastFrameMs = 0;
let nextWheelMs = 0;
let lastKeyMs = 0;
let lastDragMs = 0;
let magnetResumeMs = 0;
let magnetResumeTimer = 0;
let routeTimer = 0;
const events = new AbortController();
const dragPointer = { id: null as number | null, x: 0, y: 0, isCaptured: false, hasAdvanced: false };
// A browser may dispatch click after pointerup, once resetDrag has already run.
let suppressClick = false;

function canInteract() {
  return isMounted.value && !isIntroPlaying.value && routePhase.value === 'home' && isHomePath(location.pathname);
}

function routeSeconds() {
  if (routePhase.value === 'returning-home') return isMobile.value ? .5 : .65;
  if (routePhase.value === 'exiting-about') return isMobile.value ? .42 : .52;
  return isMobile.value ? .8 : 1.2;
}

function stackPosition(offset: number) {
  if (offset === 0) return { y: 0, rotation: 0, scale: 1 };

  const direction = Math.sign(offset);
  const distancePx = viewHeight * (isMobile.value ? .37 : .4) + (Math.abs(offset) - 1) * (isMobile.value ? 43 : 35);
  return { y: direction * distancePx, rotation: direction * (isMobile.value ? 93 : 98), scale: isMobile.value ? .76 : .8 };
}

function routePosition(offset: number) {
  const position = stackPosition(offset);
  if (isAboutRoute.value) {
    if (offset === 0) return { ...position, x: Math.max(window.innerWidth * .6, 420), opacity: 1 };
    return { ...position, x: 0, y: Math.sign(offset) * viewHeight * .6, opacity: 0 };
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
  const deltaSeconds = (nowMs - lastFrameMs) / 1000;
  lastFrameMs = nowMs;
  frameId = 0;
  let isAnimating = false;
  cardMotions.forEach(motion => {
    if (drawCard(motion, deltaSeconds)) isAnimating = true;
  });
  if (maskOffset.isMoving || maskOpacity.isMoving) {
    maskOffset.step(deltaSeconds);
    maskOpacity.step(deltaSeconds);
    drawMasks();
  }
  if (isAnimating || maskOffset.isMoving || maskOpacity.isMoving) frameId = requestAnimationFrame(renderFrame);
}

function scheduleFrame() {
  if (frameId) return;
  lastFrameMs = performance.now();
  frameId = requestAnimationFrame(renderFrame);
}

function releaseMagnet(motion: CardMotion, isDisabling = false) {
  motion.inMagnetRange = false;
  if (isDisabling && Math.hypot(motion.magnetX.value, motion.magnetY.value) <= .5) {
    motion.magnetX.set(0);
    motion.magnetY.set(0);
    drawCard(motion);
    return;
  }
  motion.magnetX.spring(0, CARD_MAGNET.releaseSpring, true);
  motion.magnetY.spring(0, CARD_MAGNET.releaseSpring, true);
}

function syncMagnet() {
  const canUseMagnet = canInteract() && !isMobile.value && !isDragging.value && performance.now() >= magnetResumeMs;
  cardMotions.forEach((motion, key) => {
    const shouldEnableMagnet = canUseMagnet && key === cursor.value;
    if (motion.isMagnetEnabled && !shouldEnableMagnet) releaseMagnet(motion, true);
    motion.isMagnetEnabled = shouldEnableMagnet;
  });
  scheduleFrame();
}

function onMouseMove(event: MouseEvent) {
  const motion = cardMotions.get(cursor.value);
  const magnet = motion?.elements?.magnet;
  if (!motion?.isMagnetEnabled || !magnet) return;

  // Measure the rendered position so the offset includes the current animation.
  const bounds = magnet.getBoundingClientRect();
  const target = getCardMagneticTarget(event.clientX - bounds.left - bounds.width / 2, event.clientY - bounds.top - bounds.height / 2);
  if (target) {
    motion.magnetX.spring(target.x, CARD_MAGNET.spring, true);
    motion.magnetY.spring(target.y, CARD_MAGNET.spring, true);
    motion.inMagnetRange = true;
  } else if (motion.inMagnetRange) {
    releaseMagnet(motion);
  } else return;
  scheduleFrame();
}

function onMouseLeave() {
  cardMotions.forEach(motion => {
    if (motion.inMagnetRange) releaseMagnet(motion);
  });
  scheduleFrame();
}

function deferMagnetAfterReturn() {
  magnetResumeMs = performance.now() + MAGNET_RESUME_DELAY_MS;
  window.clearTimeout(magnetResumeTimer);
  magnetResumeTimer = window.setTimeout(() => {
    magnetResumeMs = 0;
    syncMagnet();
  }, MAGNET_RESUME_DELAY_MS);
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
  const routeDurationSeconds = routeSeconds();
  const routeEasing = isRouteTransition ? CAROUSEL_ROUTE_EASING : undefined;
  cardMotions.forEach((_, key) => {
    if (Math.abs(key - cursor.value) > STACK_RADIUS) cardMotions.delete(key);
  });

  cardStack.value.forEach(({ key, offset }) => {
    const target = routePosition(offset);
    let motion = cardMotions.get(key);
    if (!motion) {
      const isActiveCard = offset === 0;
      const isAbout = routePhase.value === 'about';
      const isIntro = isIntroPlaying.value;
      let startY = Math.sign(offset) * viewHeight * .6;
      if (isAbout) startY = target.y;
      else if (isIntro) startY = (offset <= 0 ? -1 : 1) * viewHeight * .92;
      motion = {
        x: new MotionValue(isAbout ? target.x : 0),
        y: new MotionValue(startY),
        rotation: new MotionValue(isActiveCard && isIntro ? -(isMobile.value ? 93 : 98) : target.rotation),
        scale: new MotionValue(isAbout ? target.scale : isIntro ? (isActiveCard ? .8 : target.scale) : 1),
        opacity: new MotionValue(isActiveCard && !isIntro ? 1 : 0),
        magnetX: new MotionValue(0),
        magnetY: new MotionValue(0),
        isMagnetEnabled: false,
        inMagnetRange: false,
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
  syncMagnet();
}

function animateIntroStage(stage: IntroState['stage']) {
  if (stage < INTRO_STAGE.stack) return;

  const isShowingStack = stage < INTRO_STAGE.activeCard;
  cardMotions.forEach((motion, key) => {
    const offset = key - cursor.value;
    const isActiveCard = offset === 0;
    const shiftedOffset = isShowingStack && offset <= 0 ? offset - 1 : offset;
    const target = stackPosition(shiftedOffset);
    const durationSeconds = !isShowingStack && isActiveCard ? .82 : .72;
    const adjustmentPx = isShowingStack && isActiveCard ? (isMobile.value ? 18 : 22) : 0;
    motion.y.tween(target.y + adjustmentPx, durationSeconds);
    motion.rotation.tween(target.rotation, durationSeconds);
    motion.scale.tween(target.scale, durationSeconds);
    motion.opacity.tween(!isShowingStack && isActiveCard ? 1 : 0, durationSeconds);
  });
  maskOffset.tween(0, .72);
  maskOpacity.tween(1, .24, CAROUSEL_OPACITY_EASING);
  scheduleFrame();
}

function syncIntro(snapshot: IntroState) {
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
  introStage.value = INTRO_STAGE.indicators;
  resetDrag();

  const durationSeconds = matchMedia(REDUCED_MOTION_QUERY).matches ? 0 : routeSeconds();
  if (!isGoingToAbout) deferMagnetAfterReturn();
  maskOffset.tween(0, durationSeconds);
  maskOpacity.tween(1, durationSeconds);
  syncCards();

  routeTimer = window.setTimeout(() => {
    routePhase.value = isGoingToAbout ? 'about' : 'home';
    syncMagnet();
  }, durationSeconds * 1000 + ROUTE_SETTLE_DELAY_MS);
}

function advance(offset: number, fromDrag = false) {
  if (!canInteract()) return;

  if (performance.now() < magnetResumeMs) deferMagnetAfterReturn();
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
  const nowMs = performance.now();
  if (nowMs - lastDragMs < DRAG_REPEAT_DELAY_MS) return;
  advance(deltaY > 0 ? -1 : 1, true);
  dragPointer.hasAdvanced = true;
  lastDragMs = nowMs;
}

function onPointerDown(event: PointerEvent) {
  if (!canInteract() || (event.pointerType === 'mouse' && event.button !== 0)) return;
  suppressClick = false;
  dragPointer.id = event.pointerId;
  dragPointer.x = event.clientX;
  dragPointer.y = event.clientY;
  dragPointer.isCaptured = false;
  dragPointer.hasAdvanced = false;
}

function verticalDrag(event: PointerEvent, thresholdPx: number) {
  const deltaY = event.clientY - dragPointer.y;
  const deltaX = event.clientX - dragPointer.x;
  return Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) >= thresholdPx ? deltaY : null;
}

function onPointerMove(event: PointerEvent) {
  if (!canInteract() || dragPointer.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - dragPointer.x, event.clientY - dragPointer.y) > 9) suppressClick = true;
  const deltaY = verticalDrag(event, DRAG_MOVE_THRESHOLD_PX);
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

function onPointerEnd(event: PointerEvent) {
  if (dragPointer.id !== event.pointerId) return;
  const target = event.currentTarget as HTMLElement;
  if (dragPointer.isCaptured && target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  if (canInteract() && !dragPointer.hasAdvanced) {
    const deltaY = verticalDrag(event, DRAG_END_THRESHOLD_PX);
    if (deltaY !== null) advanceDrag(deltaY);
  }
  suppressClick ||= dragPointer.hasAdvanced || event.type === 'pointercancel';
  resetDrag();
}

function onCardClick(event: MouseEvent) {
  if (!canInteract() || (event.detail > 0 && suppressClick)) event.preventDefault();
}

function onWheel(event: WheelEvent) {
  if (!isHomePath(location.pathname)) return;
  event.preventDefault();
  if (!canInteract()) return;
  const delta = Math.abs(event.deltaY);
  const nowMs = performance.now();
  if (delta < MIN_WHEEL_DELTA || nowMs < nextWheelMs) return;
  nextWheelMs = nowMs + Math.max(MIN_WHEEL_COOLDOWN_MS, WHEEL_COOLDOWN_MS - delta);
  advance(event.deltaY > 0 ? -1 : 1);
}

function onKeyDown(event: KeyboardEvent) {
  if (!canInteract() || !['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(event.key)) return;
  if (event.repeat) {
    const nowMs = performance.now();
    if (nowMs - lastKeyMs < KEY_REPEAT_DELAY_MS) return;
    lastKeyMs = nowMs;
  }
  const focusedCard = document.activeElement?.matches('.project-card .card-magnet');
  advance(event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? 1 : -1);
  if (focusedCard) nextTick(() => document.querySelector<HTMLElement>('.project-card.current .card-magnet')?.focus({ preventScroll: true }));
}

function measureViewport() {
  viewHeight = window.innerHeight;
  isMobile.value = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}

function onResize() {
  measureViewport();
  syncCards();
}

watch(cursor, value => {
  savedCursor = value;
  syncCards();
}, { flush: 'sync' });
watch([isMobile, isIntroPlaying, isDragging], syncMagnet, { flush: 'sync' });

onMounted(() => {
  measureViewport();
  const returnIndex = projectIndex(document.body.dataset.returnSection);
  if (returnIndex >= 0 || savedCursor !== undefined) {
    deferMagnetAfterReturn();
    initialCursor = returnIndex >= 0 ? returnIndex : savedCursor ?? 0;
    cursor.value = initialCursor;
    savedCursor = initialCursor;
  }
  const snapshot = getIntro();
  isIntroPlaying.value = snapshot.playing;
  introStage.value = snapshot.stage;
  if (isAboutPath(location.pathname)) {
    routePhase.value = 'about';
    isIntroPlaying.value = false;
    introStage.value = INTRO_STAGE.indicators;
  }
  isMounted.value = true;
  maskOffset.set(isIntroPlaying.value ? viewHeight * .6 : 0);
  maskOpacity.set(isIntroPlaying.value ? 0 : 1);
  syncCards(returnIndex >= 0 ? 'snap' : savedCursor === undefined ? undefined : 'tween');

  const { signal } = events;
  window.addEventListener('wheel', onWheel, { passive: false, signal });
  window.addEventListener('keydown', onKeyDown, { signal });
  window.addEventListener('resize', onResize, { signal });
  window.addEventListener('mousemove', onMouseMove, { signal });
  document.documentElement.addEventListener('mouseleave', onMouseLeave, { signal });
  onAuthorRoute(syncRoute, signal);
  onIntro(syncIntro, signal);
});

onUnmounted(() => {
  isMounted.value = false;
  events.abort();
  cancelAnimationFrame(frameId);
  window.clearTimeout(magnetResumeTimer);
  window.clearTimeout(routeTimer);
});
</script>

<template>
  <section
    class="project-slider"
    :aria-label="t('栏目轮播')"
    :data-route-phase="routePhase"
    :data-stack-pending="isIntroPlaying && introStage < INTRO_STAGE.stack ? '' : undefined"
    :aria-hidden="isAboutRoute"
  >
    <div
      class="cards"
      :class="{ dragging: isDragging }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
      @pointerleave="onPointerEnd"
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
          :href="card.offset === 0 && !isAboutRoute ? localPath(card.project.path, locale) : undefined"
          :aria-label="t(card.project.title)"
          :aria-hidden="card.offset !== 0"
          :tabindex="isMounted && card.offset === 0 && !isIntroPlaying && !isAboutRoute ? 0 : -1"
          draggable="false"
          @click="onCardClick"
        >
          <div class="card-media">
            <div class="card-visuals" aria-hidden="true">
              <ProjectCover
                v-if="routePhase !== 'about'"
                :path="card.project.path"
                :src="covers[card.project.path]"
                :playing="isMounted && card.offset === 0 && !isIntroPlaying && routePhase === 'home'"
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
    :class="{ 'intro-visible': introStage >= INTRO_STAGE.indicators && !isAboutRoute }"
    role="img"
    :aria-label="`${t('栏目')} ${activeIndex + 1} ${t('共')} ${PROJECTS.length}`"
  >
    <span
      v-for="(_, index) in PROJECTS"
      :key="index"
      :class="{ active: index === PROJECTS.length - 1 - activeIndex }"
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
.card-visuals { position: absolute; inset: 0; pointer-events: none; }
.project-card:not(.current) .card-visuals { opacity: 0; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .current .card-magnet:is(:hover, :focus-visible) .card-visuals { --cover-zoom: 1.04; }
}
.project-card .card-copy { inset-inline: 9%; inset-block-end: 9%; color: var(--text); }
.project-card .card-copy strong { font-size: max(16px, 2.1rem); font-weight: 400; line-height: 1; }
.carousel-mask { position: absolute; left: 0; width: 100%; height: 8rem; z-index: 50; pointer-events: none; }
.carousel-mask-top { top: 0; background: linear-gradient(to bottom, var(--paper), transparent); }
.carousel-mask-bottom { bottom: 0; background: linear-gradient(to top, var(--paper), transparent); }
.carousel-dots { position: fixed; right: 8.1rem; top: 50%; transform: translateY(-50%); display: grid; gap: .8rem; z-index: 20; opacity: 0; transition: opacity .35s cubic-bezier(.215,.61,.355,1); pointer-events: none; }
.carousel-dots.intro-visible { opacity: 1; }
.carousel-dots span { width: 3px; height: 3px; border-radius: 50%; background: #1a1a1a; opacity: .2; transition: opacity .25s ease-out; }
.carousel-dots span.active { opacity: 1; }
@media (max-width: 768px) {
  .carousel-dots { right: 2.5rem; }
  .project-card .card-copy strong { font-size: 18px; }
}
</style>
