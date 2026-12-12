<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import ButtonIcon from './ButtonIcon.vue';
import ButtonMagnet from './ButtonMagnet.vue';
import { AUTHOR_ROUTE_CHANGE_EVENT } from '../lib/author-route-event';
import { CONTACT_ICONS } from '../lib/button-icons';
import { BUTTON_ROTATE_SPRING, EASE_IN_OUT_CIRC, EASE_OUT_CUBIC, useButtonMotion } from '../lib/button-motion';
import { HOME_INTRO_STAGE, subscribeHomeIntro, type HomeIntroSnapshot } from '../lib/home-intro';
import { navigate } from 'astro:transitions/client';
import { useLanguage } from '../lib/language';
import { isAboutPath, isHomePath, localizedPath, type Language } from '../lib/locale';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../lib/media-queries';

type AnimatedProperty = 'transform' | 'opacity' | 'translate' | 'backgroundColor' | 'borderRadius';
type AnimationTrack = { target: string; durationMs: number; easing: string; animation?: Animation };

const ABOUT_OFFSET_REM = -5.8;
const HOME_OPEN_OFFSET_REM = -8.7;
const ROUTE_SLIDE_DURATION_MS = 450;
const CONTACT_HIDE_DURATION_MS = 250;
const CONTACT_STAGGER_SECONDS = .05;
const INTRO_OFFSET_PX = 28;
const OPEN_ROTATION_DEG = -90;
const ACTIVE_TOGGLE_SURFACE = { backgroundColor: '#000', borderRadius: '2.7rem' };
const INACTIVE_TOGGLE_SURFACE = { backgroundColor: '#fff', borderRadius: '1.5rem' };
const EMAIL_ADDRESS = 'atbspb@qq.com';
const EMAIL_COPIED_MESSAGE = '邮箱地址已复制';
const COPY_NOTICE_DURATION_MS = 4000;
const CONTACT_SPRING = { stiffness: 200, damping: 17 };
const CONTACT_LINKS = [
  { icon: 'email', href: `mailto:${EMAIL_ADDRESS}`, label: '发送邮件并复制地址' },
  { icon: 'telegram', href: 'https://t.me/AMah1ru', label: 'Telegram' },
  { icon: 'bilibili', href: 'https://space.bilibili.com/zh-Hans/3493117248407854', label: '哔哩哔哩' },
] as const;

const props = defineProps<{ isAboutPage: boolean; initialLanguage: Language }>();
const { language, t } = useLanguage(props.initialLanguage);
const isAboutRoute = ref(props.isAboutPage);
const isReturningHome = ref(false);
const isMenuOpen = ref(props.isAboutPage);
const shouldRenderContacts = ref(props.isAboutPage);
const isMobileViewport = ref(false);
const menuElement = ref<HTMLElement | null>(null);
const toggleRouteElement = ref<HTMLElement | null>(null);
const toggleButton = ref<HTMLElement | null>(null);
const introElement = ref<HTMLElement | null>(null);
const contactRow = ref<HTMLElement | null>(null);
const chatIcon = ref<HTMLElement | null>(null);
const closeIcon = ref<HTMLElement | null>(null);
const backIcon = ref<HTMLElement | null>(null);
const introOpacity = ref(props.isAboutPage ? 1 : 0);
const introOffsetY = ref(props.isAboutPage ? 0 : INTRO_OFFSET_PX);
const { value: toggleAngle, motion: toggleRotation } = useButtonMotion(props.isAboutPage ? OPEN_ROTATION_DEG : 0);
const initialChatStyle = props.isAboutPage ? 'transform:scale(.5);opacity:0' : 'transform:scale(1);opacity:1';
const initialBackStyle = props.isAboutPage ? 'transform:scale(1);opacity:1' : 'transform:scale(.5);opacity:0';
const initialToggleStyle = props.isAboutPage ? `translate:${ABOUT_OFFSET_REM}rem 0` : 'translate:0 0';
const initialContactStyle = ref(`opacity:${props.isAboutPage ? 1 : 0};${initialToggleStyle}`);
const toggleSurfaceStyle = ref(props.isAboutPage ? ACTIVE_TOGGLE_SURFACE : INACTIVE_TOGGLE_SURFACE);
const toggleLabel = computed(() => t(isAboutRoute.value ? '返回主页' : isMenuOpen.value ? '收起社交链接' : '展开社交链接'));
const contactMotions = CONTACT_LINKS.map(() => ({
  x: useButtonMotion(props.isAboutPage ? 0 : -10),
  rotate: useButtonMotion(props.isAboutPage ? 0 : 80),
  scale: useButtonMotion(props.isAboutPage ? 1 : .8),
  opacity: useButtonMotion(props.isAboutPage ? 1 : 0),
  blur: useButtonMotion(props.isAboutPage ? 0 : 2),
}));
let authorActionsElement: HTMLElement | null = null;
let originalRowTranslate = '';
let toggleGeneration = 0;
let contactAnimationGeneration = 0;
let returnFrameId = 0;
let rowAnimation: Animation | undefined;
let targetRowTranslateX: number | undefined;
let rowTranslateX = 0;
const elementAnimations = new Map<HTMLElement, Map<AnimatedProperty, AnimationTrack>>();
let introAnimation: Animation | undefined;
let unsubscribeHomeIntro: (() => void) | undefined;
let wasIntroVisible: boolean | undefined;
const emailCopySucceeded = ref<boolean | null>(null);
const copyStatus = computed(() => {
  if (emailCopySucceeded.value === null) return '';
  return emailCopySucceeded.value ? t(EMAIL_COPIED_MESSAGE) : `${t('请手动复制邮箱地址')} ${EMAIL_ADDRESS}`;
});
const isCopyNoticeMounted = ref(false);
let copyNoticeTimerId = 0;

function prefersReducedMotion() {
  return matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getRootFontSizePx() {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
}

function getContactStyle(index: number) {
  const contact = contactMotions[index];
  return {
    transform: `translateX(${contact.x.value.value}px) scale(${contact.scale.value.value}) rotateY(${contact.rotate.value.value}deg)`,
    opacity: Math.max(0, Math.min(1, contact.opacity.value.value)),
    filter: `blur(${Math.max(0, contact.blur.value.value)}px)`,
  };
}

// Persisted elements can receive several route events without changing their animation targets.
function animateElement(
  node: HTMLElement | null, property: AnimatedProperty, target: string, durationMs: number, easing = EASE_OUT_CUBIC,
) {
  if (!node) return;
  let tracks = elementAnimations.get(node);
  if (!tracks) {
    tracks = new Map<AnimatedProperty, AnimationTrack>();
    elementAnimations.set(node, tracks);
  }
  const previous = tracks.get(property);
  if (previous?.target === target && previous.durationMs === durationMs && previous.easing === easing) {
    return previous.animation;
  }
  const from = getComputedStyle(node)[property];
  previous?.animation?.cancel();
  node.style[property] = target;
  const track: AnimationTrack = { target, durationMs, easing };
  tracks.set(property, track);
  if (prefersReducedMotion() || from === target) return;
  const animation = node.animate([{ [property]: from }, { [property]: target }], { duration: durationMs, easing, fill: 'both' });
  track.animation = animation;
  animation.onfinish = () => {
    if (tracks.get(property) !== track) return;
    track.animation = undefined;
    animation.cancel();
  };
  return animation;
}

function animateToggleIcon(node: HTMLElement | null, isVisible: boolean) {
  animateElement(node, 'transform', `scale(${isVisible ? 1 : .5})`, 250);
  animateElement(node, 'opacity', isVisible ? '1' : '0', 250);
}

function updateToggleSurface() {
  const surface = isMenuOpen.value || isAboutRoute.value ? ACTIVE_TOGGLE_SURFACE : INACTIVE_TOGGLE_SURFACE;
  animateElement(toggleButton.value, 'backgroundColor', surface.backgroundColor, 300, EASE_IN_OUT_CIRC);
  animateElement(toggleButton.value, 'borderRadius', surface.borderRadius, 280, EASE_IN_OUT_CIRC);
  toggleSurfaceStyle.value = surface;
}

function resetContacts() {
  contactMotions.forEach(contact => {
    contact.x.motion.set(-10);
    contact.opacity.motion.set(0);
    contact.rotate.motion.set(isMobileViewport.value ? 0 : 80);
    contact.scale.motion.set(isMobileViewport.value ? 1 : .8);
    contact.blur.motion.set(isMobileViewport.value ? 0 : 2);
  });
}

function getAboutTranslate(isActive: boolean) {
  return `${isActive && isAboutRoute.value ? ABOUT_OFFSET_REM * getRootFontSizePx() : 0}px 0`;
}

function slideContactRow(isVisible: boolean) {
  return animateElement(contactRow.value, 'translate', getAboutTranslate(isVisible),
    isVisible ? ROUTE_SLIDE_DURATION_MS : CONTACT_HIDE_DURATION_MS);
}

function animateContacts(isVisible: boolean) {
  const row = contactRow.value;
  if (!row) return;
  const generation = ++contactAnimationGeneration;
  const animations = [
    animateElement(row, 'opacity', isVisible ? '1' : '0', 300, 'ease-out'),
    slideContactRow(isVisible),
  ].filter((animation): animation is Animation => Boolean(animation));
  const springTracks = contactMotions.flatMap((contact, index) => {
    const delaySeconds = (isVisible ? index : contactMotions.length - 1 - index) * CONTACT_STAGGER_SECONDS;
    const tracks = [
      { axis: contact.x, target: isVisible ? 0 : -10, delaySeconds },
      { axis: contact.opacity, target: isVisible ? 1 : 0, delaySeconds },
    ];
    if (isMobileViewport.value) {
      contact.rotate.motion.set(0);
      contact.scale.motion.set(1);
      contact.blur.motion.set(0);
    } else {
      tracks.push(
        { axis: contact.rotate, target: isVisible ? 0 : 80, delaySeconds },
        { axis: contact.scale, target: isVisible ? 1 : .8, delaySeconds },
        { axis: contact.blur, target: isVisible ? 0 : 2, delaySeconds },
      );
    }
    return tracks;
  });
  let pendingTracks = springTracks.length + animations.length;
  function onTrackSettled() {
    if (--pendingTracks || generation !== contactAnimationGeneration || isVisible || isMenuOpen.value) return;
    shouldRenderContacts.value = false;
    void nextTick(() => {
      if (generation !== contactAnimationGeneration || isMenuOpen.value) return;
      elementAnimations.forEach((tracks, element) => {
        if (element !== row && !row.contains(element)) return;
        tracks.forEach(track => track.animation?.cancel());
        elementAnimations.delete(element);
      });
    });
  }
  animations.forEach(animation => { void animation.finished.then(onTrackSettled, onTrackSettled); });
  springTracks.forEach(({ axis, target, delaySeconds }) => {
    axis.motion.spring(target, CONTACT_SPRING, delaySeconds, onTrackSettled);
  });
}

function updateRowShift() {
  const offsetRem = isAboutRoute.value ? ABOUT_OFFSET_REM : isMenuOpen.value ? HOME_OPEN_OFFSET_REM : 0;
  const targetX = isMobileViewport.value && offsetRem ? offsetRem * getRootFontSizePx() : 0;
  const row = authorActionsElement;
  if (!row || targetRowTranslateX === targetX) return;
  targetRowTranslateX = targetX;
  const currentX = Number.parseFloat(getComputedStyle(row).translate);
  const startX = Number.isFinite(currentX) ? currentX : rowTranslateX;
  rowAnimation?.cancel();
  rowAnimation = undefined;
  const targetTranslate = `${targetX}px 0`;
  const applyRowShift = () => {
    rowTranslateX = targetX;
    row.style.translate = targetTranslate;
  };
  if (prefersReducedMotion()) {
    applyRowShift();
    return;
  }
  const animation = row.animate([{ translate: `${startX}px 0` }, { translate: targetTranslate }],
    { duration: ROUTE_SLIDE_DURATION_MS, easing: EASE_OUT_CUBIC, fill: 'both' });
  rowAnimation = animation;
  animation.onfinish = () => {
    if (rowAnimation !== animation || authorActionsElement !== row) return;
    applyRowShift();
    rowAnimation = undefined;
    animation.cancel();
  };
}

function updateModeIcons() {
  const showsBack = isAboutRoute.value || isReturningHome.value;
  animateToggleIcon(chatIcon.value, !isMenuOpen.value && !showsBack);
  animateToggleIcon(closeIcon.value, isMenuOpen.value && !showsBack);
  animateToggleIcon(backIcon.value, showsBack);
}

watch([isAboutRoute, isMenuOpen, isReturningHome], async ([, isOpen], [, wasOpen]) => {
  const generation = ++toggleGeneration;
  updateModeIcons();
  updateToggleSurface();
  if (isOpen !== wasOpen) toggleRotation.spring(isOpen ? OPEN_ROTATION_DEG : 0, BUTTON_ROTATE_SPRING);
  animateElement(toggleRouteElement.value, 'translate', getAboutTranslate(true), ROUTE_SLIDE_DURATION_MS);
  updateRowShift();
  if (isOpen === wasOpen) {
    slideContactRow(isOpen);
    return;
  }
  if (isOpen) {
    if (!shouldRenderContacts.value) {
      resetContacts();
      initialContactStyle.value = 'opacity:0;translate:0 0';
      shouldRenderContacts.value = true;
    }
    await nextTick();
    if (generation !== toggleGeneration) return;
  }
  animateContacts(isOpen);
});

function handleResize() {
  const wasMobile = isMobileViewport.value;
  isMobileViewport.value = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
  updateRowShift();
  animateElement(toggleRouteElement.value, 'translate', getAboutTranslate(true), ROUTE_SLIDE_DURATION_MS);
  slideContactRow(isMenuOpen.value);
  if (wasMobile !== isMobileViewport.value) animateContacts(isMenuOpen.value);
}

function syncHomeIntro(snapshot: HomeIntroSnapshot) {
  const isVisible = !snapshot.playing || snapshot.stage >= HOME_INTRO_STAGE.actions;
  if (isVisible === wasIntroVisible) return;
  wasIntroVisible = isVisible;
  const targetOpacity = isVisible ? 1 : 0;
  const targetOffsetY = isVisible ? 0 : INTRO_OFFSET_PX;
  introAnimation?.cancel();
  function applyIntroStyle() {
    introOpacity.value = targetOpacity;
    introOffsetY.value = targetOffsetY;
  }
  if (!introElement.value || prefersReducedMotion()) {
    applyIntroStyle();
    return;
  }
  const isEntering = isVisible && snapshot.playing;
  const animation = introElement.value.animate([
    { opacity: introOpacity.value, transform: `translateY(${introOffsetY.value}px)` },
    { opacity: targetOpacity, transform: `translateY(${targetOffsetY}px)` },
  ], { duration: isEntering ? 720 : 0, delay: isEntering ? 80 : 0, easing: 'cubic-bezier(.32,0,0,1)', fill: 'both' });
  introAnimation = animation;
  animation.onfinish = () => {
    applyIntroStyle();
    animation.cancel();
  };
}

async function copyEmailAddress() {
  let isCopied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(EMAIL_ADDRESS);
      isCopied = true;
    } catch {}
  }
  if (!menuElement.value) return;

  if (!isCopied) {
    const previousFocus = document.activeElement;
    const input = document.createElement('textarea');
    input.value = EMAIL_ADDRESS;
    input.readOnly = true;
    input.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(input);
    try {
      input.select();
      isCopied = document.execCommand('copy');
    } catch {} finally {
      input.remove();
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    }
  }

  emailCopySucceeded.value = isCopied;
  window.clearTimeout(copyNoticeTimerId);
  copyNoticeTimerId = window.setTimeout(() => { emailCopySucceeded.value = null; }, COPY_NOTICE_DURATION_MS);
}

function refreshAuthorActions() {
  const nextElement = menuElement.value?.closest<HTMLElement>('.author-actions') ?? null;
  if (nextElement === authorActionsElement) return;
  rowAnimation?.cancel();
  rowAnimation = undefined;
  targetRowTranslateX = undefined;
  authorActionsElement = nextElement;
  originalRowTranslate = nextElement?.style.translate ?? '';
}

function setAuthorRoute(pathname: string) {
  const nextIsAbout = isAboutPath(pathname);
  if (nextIsAbout === isAboutRoute.value) return;
  cancelAnimationFrame(returnFrameId);
  returnFrameId = 0;
  isAboutRoute.value = nextIsAbout;
  isReturningHome.value = !nextIsAbout;
  if (nextIsAbout) isMenuOpen.value = true;
}

function finishReturningHome() {
  if (!isReturningHome.value || returnFrameId || !isHomePath(location.pathname)) return;
  returnFrameId = requestAnimationFrame(() => {
    returnFrameId = 0;
    if (isAboutRoute.value || !isHomePath(location.pathname)) return;
    isReturningHome.value = false;
    isMenuOpen.value = false;
  });
}

function handleAuthorRouteChange(event: WindowEventMap[typeof AUTHOR_ROUTE_CHANGE_EVENT]) {
  refreshAuthorActions();
  setAuthorRoute(event.detail.pathname);
}

function syncRoute() {
  refreshAuthorActions();
  setAuthorRoute(location.pathname);
  finishReturningHome();
  updateRowShift();
}

function handleToggle() {
  if (isAboutRoute.value) {
    void navigate(localizedPath('/', language.value));
  } else {
    isMenuOpen.value = !isMenuOpen.value;
  }
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  if (isAboutRoute.value || isMenuOpen.value) handleToggle();
}

onMounted(() => {
  isCopyNoticeMounted.value = true;
  refreshAuthorActions();
  handleResize();
  syncRoute();
  updateModeIcons();
  updateToggleSurface();
  window.addEventListener('resize', handleResize);
  window.addEventListener(AUTHOR_ROUTE_CHANGE_EVENT, handleAuthorRouteChange);
  window.addEventListener('keydown', handleKeyDown);
  document.addEventListener('astro:page-load', syncRoute);
  document.addEventListener('astro:after-swap', syncRoute);
  unsubscribeHomeIntro = subscribeHomeIntro(snapshot => { void nextTick(() => syncHomeIntro(snapshot)); });
});

onUnmounted(() => {
  unsubscribeHomeIntro?.();
  introAnimation?.cancel();
  rowAnimation?.cancel();
  window.clearTimeout(copyNoticeTimerId);
  elementAnimations.forEach(tracks => tracks.forEach(track => track.animation?.cancel()));
  elementAnimations.clear();
  cancelAnimationFrame(returnFrameId);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener(AUTHOR_ROUTE_CHANGE_EVENT, handleAuthorRouteChange);
  window.removeEventListener('keydown', handleKeyDown);
  document.removeEventListener('astro:page-load', syncRoute);
  document.removeEventListener('astro:after-swap', syncRoute);
  if (authorActionsElement) authorActionsElement.style.translate = originalRowTranslate;
});
</script>

<template>
  <div ref="menuElement" class="social-menu">
    <div ref="toggleRouteElement" class="social-toggle-position" :style="initialToggleStyle">
      <div ref="introElement" class="social-intro" :style="{ opacity: introOpacity, transform: `translateY(${introOffsetY}px)` }">
        <ButtonMagnet>
          <button
            ref="toggleButton"
            class="social-button social-toggle"
            :class="{ 'social-toggle-active': isMenuOpen || isAboutRoute }"
            type="button"
            :style="[toggleSurfaceStyle, { transform: `rotate(${toggleAngle}deg)` }]"
            :aria-expanded="isAboutRoute ? undefined : isMenuOpen"
            :aria-label="toggleLabel"
            @click="handleToggle"
          >
            <span class="social-icon-mask" aria-hidden="true">
              <span ref="chatIcon" class="social-toggle-icon" :style="initialChatStyle"><ButtonIcon name="chat" color="#1a1a1a" /></span>
              <span ref="closeIcon" class="social-toggle-icon" style="transform:scale(.5);opacity:0"><ButtonIcon name="close" color="#fff" /></span>
              <span ref="backIcon" class="social-toggle-icon" :style="initialBackStyle">
                <span style="display:inline-flex;transform:rotate(90deg)"><ButtonIcon name="back" color="#f6f6f6" /></span>
              </span>
            </span>
          </button>
        </ButtonMagnet>
      </div>
    </div>
    <div
      v-if="shouldRenderContacts"
      ref="contactRow"
      class="social-links"
      :class="{ 'social-links-open': isMenuOpen }"
      :aria-hidden="!isMenuOpen"
      :style="initialContactStyle"
    >
      <ButtonMagnet v-for="(contact, index) in CONTACT_LINKS" :key="contact.icon">
        <a
          class="social-button social-contact"
          :style="getContactStyle(index)"
          :href="contact.href"
          :aria-label="t(contact.label)"
          :title="contact.icon === 'email' ? EMAIL_ADDRESS : t(contact.label)"
          :tabindex="isMenuOpen ? 0 : -1"
          :target="contact.icon === 'email' ? undefined : '_blank'"
          :rel="contact.icon === 'email' ? undefined : 'noreferrer'"
          @click="contact.icon === 'email' && copyEmailAddress()"
        >
          <component :is="CONTACT_ICONS[contact.icon]" size="1.4rem" :stroke-width="1.6" />
        </a>
      </ButtonMagnet>
    </div>
    <Teleport v-if="isCopyNoticeMounted" to="#email-copy-notice-target">
      <div class="email-copy-notice" role="status" aria-atomic="true">
        <Transition name="copy-notice">
          <p v-if="copyStatus">{{ copyStatus }}</p>
        </Transition>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.social-menu, .social-toggle-position, .social-intro { position: relative; width: 5.4rem; height: 5.4rem; }
.social-menu { flex-shrink: 0; }
.social-toggle-position { will-change: translate; }
.social-intro { will-change: transform, opacity; }
.social-button { position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 5.4rem; height: 5.4rem; min-width: 5.4rem; padding: 2rem; border: 0; border-radius: 1.5rem; background: #fff; color: #1a1a1a; font: inherit; line-height: 1; cursor: pointer; scale: 1; transition: scale .3s cubic-bezier(.075,.82,.165,1); }
.social-toggle { will-change: transform; }
.social-toggle-active { color: #fff; }
.social-icon-mask { position: relative; width: 2rem; height: 2rem; overflow: hidden; }
.social-toggle-icon { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; will-change: transform, opacity; }
.social-links { position: absolute; left: 100%; top: 0; display: flex; gap: .4rem; margin-left: .4rem; pointer-events: none; will-change: opacity; }
.social-links-open { pointer-events: auto; }
.social-contact { will-change: transform, opacity, filter; }
.email-copy-notice {
  position: fixed;
  inset-inline: 16px;
  inset-block-end: max(24px, calc(env(safe-area-inset-bottom) + 12px));
  z-index: 100;
  color: #595959;
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  pointer-events: none;
}
.copy-notice-enter-active, .copy-notice-leave-active { transition: opacity 180ms ease; }
.copy-notice-enter-from, .copy-notice-leave-to { opacity: 0; }
@media (max-width: 768px) {
  .email-copy-notice { inset-block-end: calc(max(20px, 4rem, env(safe-area-inset-bottom)) + 5.4rem + 12px); }
}
@media (prefers-reduced-motion: reduce) {
  .copy-notice-enter-active, .copy-notice-leave-active { transition: none; }
  .social-button { transition: none; }
}
@media (hover: hover) { .social-button:hover { scale: 1.037; } }
.social-button:active { scale: .97; }
.social-button:focus-visible { outline: 2px solid #1a1a1a; outline-offset: 2px; }
</style>
