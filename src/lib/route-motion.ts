import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from 'astro:transitions/client';
import { PROJECTS } from '../data/projects';
import { DEFAULT_LANGUAGE, isAboutPath, isHomePath, languageFromPath, localizedPath } from './locale';
import { startAboutExit, type AboutExit } from './about-exit';
import { captureAuthorTransition } from './author-route-motion';
import { AUTHOR_ROUTE_CHANGE_EVENT } from './author-route-event';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from './media-queries';

let isRouteMotionInstalled = false;
type RouteTransition = 'home-about' | 'about-home' | 'language' | 'section-open' | 'section-close' | 'section-next' | 'section-prev';
type AboutScrollPosition = { left: number; top: number; anchorIndex: number; anchorTop: number; isAtBottom: boolean };
const ABOUT_SCROLL_ANCHORS = '[data-about-rich-text], .github-widget, [data-about-globe]';
const ROUTE_TRANSITION_DURATION_PROPERTY = '--route-transition-duration';
const ABOUT_HEADER_BOTTOM_PROPERTY = '--about-header-bottom';
const ROUTE_CLEANUP_DELAY_MS = 80;

function getAboutScrollAnchors(page: HTMLElement) {
  return page.querySelectorAll<HTMLElement>(ABOUT_SCROLL_ANCHORS);
}

function captureAboutScroll(page: HTMLElement): AboutScrollPosition {
  const top = scrollY;
  const maxScroll = document.documentElement.scrollHeight - document.documentElement.clientHeight;
  let anchorIndex = -1;
  let anchorTop = Infinity;
  if (top > 0) {
    getAboutScrollAnchors(page).forEach((anchor, index) => {
      if (getComputedStyle(anchor).position === 'fixed') return;
      const bounds = anchor.getBoundingClientRect();
      if (Math.abs(bounds.top) >= Math.abs(anchorTop)) return;
      anchorIndex = index;
      anchorTop = bounds.top;
    });
  }
  return { left: scrollX, top, anchorIndex, anchorTop, isAtBottom: top > 0 && maxScroll - top <= 1 };
}

function restoreAboutScroll(page: HTMLElement, position: AboutScrollPosition) {
  const anchor = getAboutScrollAnchors(page)[position.anchorIndex];
  const top = position.isAtBottom
    ? document.documentElement.scrollHeight
    : anchor ? scrollY + anchor.getBoundingClientRect().top - position.anchorTop : position.top;
  window.scrollTo({ left: position.left, top, behavior: 'instant' });
}

function getTransitionDurationMs(transition: RouteTransition) {
  if (matchMedia(REDUCED_MOTION_QUERY).matches) return 0;
  if (transition === 'language') return 220;
  const mobile = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
  if (transition === 'section-open' || transition === 'section-close') return mobile ? 490 : 620;
  if (transition === 'section-next' || transition === 'section-prev') return mobile ? 340 : 420;
  return mobile ? 800 : 1200;
}

function getRouteTransition(fromPath: string, toPath: string): RouteTransition | undefined {
  if (isHomePath(fromPath) && isAboutPath(toPath)) return 'home-about';
  if (isAboutPath(fromPath) && isHomePath(toPath)) return 'about-home';
  const from = localizedPath(fromPath, DEFAULT_LANGUAGE);
  const to = localizedPath(toPath, DEFAULT_LANGUAGE);
  if (from === to) return languageFromPath(fromPath) !== languageFromPath(toPath) ? 'language' : undefined;

  const origin = PROJECTS.findIndex(project => from.startsWith(`${project.path}/`));
  const destination = PROJECTS.findIndex(project => to.startsWith(`${project.path}/`));
  if (from === '/' && destination >= 0) return 'section-open';
  if (to === '/' && origin >= 0) return 'section-close';
  if (origin >= 0 && origin === destination) {
    // Article detail sits one step deeper than its archive.
    return to.startsWith(from) ? 'section-next' : 'section-prev';
  }
}

function syncAuthorRoute(pathname: string) {
  const isAbout = isAboutPath(pathname);
  document.documentElement.dataset.authorRoute = isAbout ? 'about' : 'home';
  const aboutLink = document.querySelector<HTMLElement>('.author-user-route');
  if (aboutLink) {
    aboutLink.inert = isAbout;
    aboutLink.setAttribute('aria-hidden', String(isAbout));
  }
  window.dispatchEvent(new CustomEvent(AUTHOR_ROUTE_CHANGE_EVENT, { detail: { pathname } }));
}

export function installRouteMotion() {
  if (isRouteMotionInstalled) return;
  isRouteMotionInstalled = true;
  let cleanupTimerId = 0;
  let navigationId = 0;
  let aboutExit: AboutExit | undefined;
  let routeAnimationFinished: Promise<void> | undefined;
  let aboutLanguageScroll: AboutScrollPosition | undefined;
  let animateAuthor: ReturnType<typeof captureAuthorTransition> | undefined;
  const authorAnimations = new Set<Animation>();
  syncAuthorRoute(location.pathname);

  function clearTransition() {
    clearTimeout(cleanupTimerId);
    aboutLanguageScroll = undefined;
    delete document.documentElement.dataset.routeTransition;
    document.documentElement.style.removeProperty(ROUTE_TRANSITION_DURATION_PROPERTY);
  }

  function cancelAboutExit() {
    aboutExit?.cancel();
    aboutExit = undefined;
  }

  document.addEventListener('astro:before-preparation', event => {
    const preparation = event as TransitionBeforePreparationEvent;
    const { to, from, signal, loader } = preparation;
    const currentNavigationId = ++navigationId;
    cancelAboutExit();
    clearTransition();
    routeAnimationFinished = undefined;
    animateAuthor = undefined;
    const transition = getRouteTransition(from.pathname, to.pathname);
    if (transition) {
      document.documentElement.dataset.routeTransition = transition;
      document.documentElement.style.setProperty(ROUTE_TRANSITION_DURATION_PROPERTY, `${getTransitionDurationMs(transition)}ms`);
    }
    if (transition === 'about-home') {
      preparation.loader = async () => {
        const exit = startAboutExit(() => {
          if (currentNavigationId !== navigationId) return;
          aboutExit = undefined;
          clearTransition();
        });
        aboutExit = exit;
        try {
          await loader();
        } catch (error) {
          if (currentNavigationId === navigationId) {
            cancelAboutExit();
            clearTransition();
          }
          throw error;
        }
        if (signal.aborted || currentNavigationId !== navigationId) return;
        if (preparation.defaultPrevented || !isHomePath(preparation.to.pathname)) {
          cancelAboutExit();
          clearTransition();
        }
      };
    }
    signal.addEventListener('abort', () => {
      if (currentNavigationId !== navigationId) return;
      cancelAboutExit();
      clearTransition();
      animateAuthor = undefined;
      syncAuthorRoute(location.pathname);
    }, { once: true });
    if (transition !== 'home-about' && transition !== 'about-home') syncAuthorRoute(to.pathname);
  });

  document.addEventListener('astro:before-swap', event => {
    const swapEvent = event as TransitionBeforeSwapEvent;
    const destination = swapEvent.newDocument;
    const destinationAbout = destination.querySelector<HTMLElement>('[data-about-page]');
    const currentRoot = document.documentElement;
    const destinationRoot = destination.documentElement;
    const transition = currentRoot.dataset.routeTransition as RouteTransition | undefined;
    if (transition === 'section-close') {
      destination.body.dataset.returnSection = localizedPath(swapEvent.from.pathname, DEFAULT_LANGUAGE);
    }
    if (transition) {
      destinationRoot.dataset.routeTransition = transition;
      destinationRoot.style.setProperty(
        ROUTE_TRANSITION_DURATION_PROPERTY,
        currentRoot.style.getPropertyValue(ROUTE_TRANSITION_DURATION_PROPERTY),
      );
    }
    if (transition === 'home-about' || transition === 'about-home') {
      if (getTransitionDurationMs(transition) > 0) animateAuthor = captureAuthorTransition();
      void swapEvent.viewTransition.ready.catch(() => {});
      swapEvent.viewTransition.skipTransition();
    } else if (transition) {
      routeAnimationFinished = swapEvent.viewTransition.finished;
    }
    if (transition === 'home-about' || transition === 'language') {
      destination.querySelector('[data-about-reveal-pending]')?.removeAttribute('data-about-reveal-pending');
    }
    if (transition === 'language') {
      const sourceAbout = document.querySelector<HTMLElement>('[data-about-page]');
      if (sourceAbout && destinationAbout && swapEvent.navigationType !== 'traverse') {
        aboutLanguageScroll = captureAboutScroll(sourceAbout);
        // Keep the content offset stable until the destination measures its header.
        const headerBottom = sourceAbout.style.getPropertyValue(ABOUT_HEADER_BOTTOM_PROPERTY);
        if (headerBottom) destinationAbout.style.setProperty(ABOUT_HEADER_BOTTOM_PROPERTY, headerBottom);
      }
    }
    destinationRoot.dataset.authorRoute = destinationAbout ? 'about' : 'home';
    if (aboutExit) {
      const exit = aboutExit;
      exit.beforeSwap();
      const currentNavigationId = navigationId;
      const originalSwap = swapEvent.swap;
      // Astro invokes swap synchronously and does not await an async override.
      swapEvent.swap = () => {
        originalSwap();
        if (currentNavigationId === navigationId) exit.afterSwap();
      };
    }
  }, { capture: true });

  document.addEventListener('astro:page-load', () => {
    syncAuthorRoute(location.pathname);
    const currentNavigationId = navigationId;
    const transition = document.documentElement.dataset.routeTransition as RouteTransition | undefined;
    if (!transition || transition === 'about-home') return;
    const cleanup = () => { if (currentNavigationId === navigationId) clearTransition(); };
    if (routeAnimationFinished) {
      void routeAnimationFinished.then(cleanup, cleanup);
      return;
    }
    clearTimeout(cleanupTimerId);
    cleanupTimerId = window.setTimeout(cleanup, getTransitionDurationMs(transition) + ROUTE_CLEANUP_DELAY_MS);
  });

  document.addEventListener('astro:after-swap', () => {
    if (aboutLanguageScroll) {
      const page = document.querySelector<HTMLElement>('[data-about-page]');
      if (page) restoreAboutScroll(page, aboutLanguageScroll);
      aboutLanguageScroll = undefined;
    }
    authorAnimations.forEach(animation => animation.cancel());
    authorAnimations.clear();
    const animations = animateAuthor?.() ?? [];
    animateAuthor = undefined;
    for (const animation of animations) {
      authorAnimations.add(animation);
      void animation.finished.then(() => animation.cancel(), () => {}).then(() => authorAnimations.delete(animation));
    }
    // Align the destination before page scripts measure the shared header.
    syncAuthorRoute(location.pathname);
  }, { capture: true });
}
