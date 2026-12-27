<script lang="ts">
import { createLucideIcon, Mail } from '@lucide/vue';

const EMAIL = 'atbspb@qq.com';
const CONTACTS = [
  { id: 'email', icon: Mail, href: `mailto:${EMAIL}`, label: '发送邮件并复制地址' },
  {
    id: 'telegram',
    icon: createLucideIcon('Telegram', [
      ['path', { d: 'M20.4 3.1C18.9 3.3 8.8 7.6 3.2 10.1C1.7 10.8 1.9 11.6 3.2 12L7 13.2Q9.3 13.9 11.1 15.1L16.8 19C18.5 20.1 19.4 19.5 19.8 17.7C20.4 14.2 21.6 7.1 21.8 4.7Q22 2.9 20.4 3.1Z' }],
      ['path', { d: 'M9.9 14.4 15.4 9.2' }],
    ]),
    href: 'https://t.me/AMah1ru', label: 'Telegram',
  },
  {
    id: 'bilibili',
    icon: createLucideIcon('Bilibili', [
      ['rect', { x: 2, y: 7, width: 20, height: 13.5, rx: 2.8 }],
      ['path', { d: 'M6.3 3.5 9.8 7m4.4 0 3.5-3.5M7.8 13v2.1m8.4-2.1v2.1' }],
    ]),
    href: 'https://space.bilibili.com/zh-Hans/3493117248407854', label: '哔哩哔哩',
  },
] as const;
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { ChevronLeft, MessageCircleMore, X } from '@lucide/vue';
import ButtonMagnet from './ButtonMagnet.vue';
import { onAuthorRoute } from '../../lib/route-motion';
import { BUTTON_ROTATE_SPRING, EASE_IN_OUT_CIRC, EASE_OUT_CUBIC, useButtonMotion } from './button-motion';
import { INTRO_STAGE, onIntro, type IntroState } from '../home/intro';
import { navigate } from 'astro:transitions/client';
import { useLocale } from '../../lib/i18n';
import { isAboutPath, isHomePath, localPath, type Locale } from '../../lib/locale';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../../lib/media-queries';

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
const EMAIL_COPIED_MESSAGE = '邮箱地址已复制';
const COPY_NOTICE_DURATION_MS = 4000;
const CONTACT_SPRING = { stiffness: 200, damping: 17 };

const props = defineProps<{ isAboutPage: boolean; initialLocale: Locale }>();
const { locale, t } = useLocale(props.initialLocale);
const isAboutRoute = ref(props.isAboutPage);
const isReturningHome = ref(false);
const isOpen = ref(props.isAboutPage);
const showContacts = ref(props.isAboutPage);
const isMobile = ref(false);
const menu = ref<HTMLElement | null>(null);
const toggleWrap = ref<HTMLElement | null>(null);
const toggleButton = ref<HTMLElement | null>(null);
const intro = ref<HTMLElement | null>(null);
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
const toggleLabel = computed(() => t(isAboutRoute.value ? '返回主页' : isOpen.value ? '收起社交链接' : '展开社交链接'));
const contactMotions = CONTACTS.map(() => ({
  x: useButtonMotion(props.isAboutPage ? 0 : -10),
  rotate: useButtonMotion(props.isAboutPage ? 0 : 80),
  scale: useButtonMotion(props.isAboutPage ? 1 : .8),
  opacity: useButtonMotion(props.isAboutPage ? 1 : 0),
  blur: useButtonMotion(props.isAboutPage ? 0 : 2),
}));
let actions: HTMLElement | null = null;
let initialShift = '';
let toggleRun = 0;
let contactsRun = 0;
let returnFrameId = 0;
let rowAnimation: Animation | undefined;
let targetShift: number | undefined;
let rowShift = 0;
const elementAnimations = new Map<HTMLElement, Map<AnimatedProperty, AnimationTrack>>();
let introAnimation: Animation | undefined;
const events = new AbortController();
let wasIntroVisible: boolean | undefined;
const emailCopied = ref<boolean | null>(null);
const copyStatus = computed(() => {
  if (emailCopied.value === null) return '';
  return emailCopied.value ? t(EMAIL_COPIED_MESSAGE) : `${t('请手动复制邮箱地址')} ${EMAIL}`;
});
const hasCopyTarget = ref(false);
let copyTimer = 0;

function prefersReducedMotion() {
  return matchMedia(REDUCED_MOTION_QUERY).matches;
}

function rootFontPx() {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
}

function contactStyle(index: number) {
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

function syncSurface() {
  const surface = isOpen.value || isAboutRoute.value ? ACTIVE_TOGGLE_SURFACE : INACTIVE_TOGGLE_SURFACE;
  animateElement(toggleButton.value, 'backgroundColor', surface.backgroundColor, 300, EASE_IN_OUT_CIRC);
  animateElement(toggleButton.value, 'borderRadius', surface.borderRadius, 280, EASE_IN_OUT_CIRC);
  toggleSurfaceStyle.value = surface;
}

function resetContacts() {
  contactMotions.forEach(contact => {
    contact.x.motion.set(-10);
    contact.opacity.motion.set(0);
    contact.rotate.motion.set(isMobile.value ? 0 : 80);
    contact.scale.motion.set(isMobile.value ? 1 : .8);
    contact.blur.motion.set(isMobile.value ? 0 : 2);
  });
}

function aboutShift(isActive: boolean) {
  return `${isActive && isAboutRoute.value ? ABOUT_OFFSET_REM * rootFontPx() : 0}px 0`;
}

function slideContactRow(isVisible: boolean) {
  return animateElement(contactRow.value, 'translate', aboutShift(isVisible),
    isVisible ? ROUTE_SLIDE_DURATION_MS : CONTACT_HIDE_DURATION_MS);
}

function animateContacts(isVisible: boolean) {
  const row = contactRow.value;
  if (!row) return;
  const generation = ++contactsRun;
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
    if (isMobile.value) {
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
  const onTrackSettled = () => {
    if (--pendingTracks || generation !== contactsRun || isVisible || isOpen.value) return;
    showContacts.value = false;
    void nextTick(() => {
      if (generation !== contactsRun || isOpen.value) return;
      elementAnimations.get(row)?.forEach(track => track.animation?.cancel());
      elementAnimations.delete(row);
    });
  };
  animations.forEach(animation => { void animation.finished.then(onTrackSettled, onTrackSettled); });
  springTracks.forEach(({ axis, target, delaySeconds }) => {
    axis.motion.spring(target, CONTACT_SPRING, delaySeconds, onTrackSettled);
  });
}

function updateRowShift() {
  const offsetRem = isAboutRoute.value ? ABOUT_OFFSET_REM : isOpen.value ? HOME_OPEN_OFFSET_REM : 0;
  const targetX = isMobile.value && offsetRem ? offsetRem * rootFontPx() : 0;
  const row = actions;
  if (!row || targetShift === targetX) return;
  targetShift = targetX;
  const currentX = Number.parseFloat(getComputedStyle(row).translate);
  const startX = Number.isFinite(currentX) ? currentX : rowShift;
  rowAnimation?.cancel();
  rowAnimation = undefined;
  const targetTranslate = `${targetX}px 0`;
  const applyRowShift = () => {
    rowShift = targetX;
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
    if (rowAnimation !== animation || actions !== row) return;
    applyRowShift();
    rowAnimation = undefined;
    animation.cancel();
  };
}

function syncIcons() {
  const showsBack = isAboutRoute.value || isReturningHome.value;
  animateToggleIcon(chatIcon.value, !isOpen.value && !showsBack);
  animateToggleIcon(closeIcon.value, isOpen.value && !showsBack);
  animateToggleIcon(backIcon.value, showsBack);
}

watch([isAboutRoute, isOpen, isReturningHome], async ([, isOpen], [, wasOpen]) => {
  const generation = ++toggleRun;
  syncIcons();
  syncSurface();
  if (isOpen !== wasOpen) toggleRotation.spring(isOpen ? OPEN_ROTATION_DEG : 0, BUTTON_ROTATE_SPRING);
  animateElement(toggleWrap.value, 'translate', aboutShift(true), ROUTE_SLIDE_DURATION_MS);
  updateRowShift();
  if (isOpen === wasOpen) {
    slideContactRow(isOpen);
    return;
  }
  if (isOpen) {
    if (!showContacts.value) {
      resetContacts();
      initialContactStyle.value = 'opacity:0;translate:0 0';
      showContacts.value = true;
    }
    await nextTick();
    if (generation !== toggleRun) return;
  }
  animateContacts(isOpen);
});

function onResize() {
  const wasMobile = isMobile.value;
  isMobile.value = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
  updateRowShift();
  animateElement(toggleWrap.value, 'translate', aboutShift(true), ROUTE_SLIDE_DURATION_MS);
  slideContactRow(isOpen.value);
  if (wasMobile !== isMobile.value) animateContacts(isOpen.value);
}

function syncIntro(snapshot: IntroState) {
  const isVisible = !snapshot.playing || snapshot.stage >= INTRO_STAGE.actions;
  if (isVisible === wasIntroVisible) return;
  wasIntroVisible = isVisible;
  const targetOpacity = isVisible ? 1 : 0;
  const targetOffsetY = isVisible ? 0 : INTRO_OFFSET_PX;
  introAnimation?.cancel();
  function applyIntroStyle() {
    introOpacity.value = targetOpacity;
    introOffsetY.value = targetOffsetY;
  }
  if (!intro.value || prefersReducedMotion()) {
    applyIntroStyle();
    return;
  }
  const isEntering = isVisible && snapshot.playing;
  const animation = intro.value.animate([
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
      await navigator.clipboard.writeText(EMAIL);
      isCopied = true;
    } catch {}
  }
  if (!menu.value) return;

  if (!isCopied) {
    const previousFocus = document.activeElement;
    const input = document.createElement('textarea');
    input.value = EMAIL;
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

  emailCopied.value = isCopied;
  window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => { emailCopied.value = null; }, COPY_NOTICE_DURATION_MS);
}

function findActions() {
  const nextElement = menu.value?.closest<HTMLElement>('.author-actions') ?? null;
  if (nextElement === actions) return;
  rowAnimation?.cancel();
  rowAnimation = undefined;
  targetShift = undefined;
  actions = nextElement;
  initialShift = nextElement?.style.translate ?? '';
}

function setAuthorRoute(pathname: string) {
  const nextIsAbout = isAboutPath(pathname);
  if (nextIsAbout === isAboutRoute.value) return;
  cancelAnimationFrame(returnFrameId);
  returnFrameId = 0;
  isAboutRoute.value = nextIsAbout;
  isReturningHome.value = !nextIsAbout;
  if (nextIsAbout) isOpen.value = true;
}

function finishReturningHome() {
  if (!isReturningHome.value || returnFrameId || !isHomePath(location.pathname)) return;
  returnFrameId = requestAnimationFrame(() => {
    returnFrameId = 0;
    if (isAboutRoute.value || !isHomePath(location.pathname)) return;
    isReturningHome.value = false;
    isOpen.value = false;
  });
}

function syncRoute(pathname: string) {
  findActions();
  setAuthorRoute(pathname);
  if (pathname !== location.pathname) return;
  finishReturningHome();
  updateRowShift();
}

function toggle() {
  if (isAboutRoute.value) {
    void navigate(localPath('/', locale.value));
  } else {
    isOpen.value = !isOpen.value;
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  if (isAboutRoute.value || isOpen.value) toggle();
}

onMounted(() => {
  hasCopyTarget.value = true;
  findActions();
  onResize();
  syncRoute(location.pathname);
  syncIcons();
  syncSurface();
  const { signal } = events;
  window.addEventListener('resize', onResize, { signal });
  onAuthorRoute(syncRoute, signal);
  window.addEventListener('keydown', onKeyDown, { signal });
  onIntro(snapshot => { void nextTick(() => syncIntro(snapshot)); }, signal);
});

onUnmounted(() => {
  events.abort();
  introAnimation?.cancel();
  rowAnimation?.cancel();
  window.clearTimeout(copyTimer);
  elementAnimations.forEach(tracks => tracks.forEach(track => track.animation?.cancel()));
  elementAnimations.clear();
  cancelAnimationFrame(returnFrameId);
  if (actions) actions.style.translate = initialShift;
});
</script>

<template>
  <div ref="menu" class="social-menu">
    <div ref="toggleWrap" class="social-toggle-position" :style="initialToggleStyle">
      <div ref="intro" class="social-intro" :style="{ opacity: introOpacity, transform: `translateY(${introOffsetY}px)` }">
        <ButtonMagnet>
          <button
            ref="toggleButton"
            class="social-button social-toggle"
            :class="{ 'social-toggle-active': isOpen || isAboutRoute }"
            type="button"
            :style="[toggleSurfaceStyle, { transform: `rotate(${toggleAngle}deg)` }]"
            :aria-expanded="isAboutRoute ? undefined : isOpen"
            :aria-label="toggleLabel"
            @click="toggle"
          >
            <span class="social-icon-mask" aria-hidden="true">
              <span ref="chatIcon" class="social-toggle-icon" :style="initialChatStyle"><MessageCircleMore size="1.4rem" color="#1a1a1a" /></span>
              <span ref="closeIcon" class="social-toggle-icon" style="transform:scale(.5);opacity:0"><X size="1.4rem" color="#fff" /></span>
              <span ref="backIcon" class="social-toggle-icon" :style="initialBackStyle">
                <ChevronLeft size="1.4rem" color="#f6f6f6" style="transform:rotate(90deg)" />
              </span>
            </span>
          </button>
        </ButtonMagnet>
      </div>
    </div>
    <div
      v-if="showContacts"
      ref="contactRow"
      class="social-links"
      :class="{ 'social-links-open': isOpen }"
      :aria-hidden="!isOpen"
      :style="initialContactStyle"
    >
      <ButtonMagnet v-for="(contact, index) in CONTACTS" :key="contact.id">
        <a
          class="social-button social-contact"
          :style="contactStyle(index)"
          :href="contact.href"
          :aria-label="t(contact.label)"
          :title="contact.id === 'email' ? EMAIL : t(contact.label)"
          :tabindex="isOpen ? 0 : -1"
          :target="contact.id === 'email' ? undefined : '_blank'"
          :rel="contact.id === 'email' ? undefined : 'noreferrer'"
          @click="contact.id === 'email' && copyEmailAddress()"
        >
          <component :is="contact.icon" size="1.4rem" :stroke-width="1.6" />
        </a>
      </ButtonMagnet>
    </div>
    <Teleport v-if="hasCopyTarget" to="#email-copy-notice-target">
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
