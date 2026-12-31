import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from 'astro:transitions/client';
import { projectIndex } from '../data/projects';
import { DEFAULT_LOCALE, isAboutPath, isHomePath, localeFromPath, localPath } from './locale';
import { startAboutExit, type AboutExit } from '../features/about/exit';
import { loadWarmAuthorRoute, warmAuthorRoute } from '../features/author/route-preload';
import { captureAuthor } from '../features/author/transition';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from './media-queries';

const AUTHOR_ROUTE_EVENT = 'aneko:author-route';
type AuthorRoute = { pathname: string; preparing: boolean };

declare global {
  interface WindowEventMap {
    [AUTHOR_ROUTE_EVENT]: CustomEvent<AuthorRoute>;
  }
}

export function onAuthorRoute(
  listener: (path: string) => void, signal: AbortSignal, { includePreparation = false } = {},
) {
  window.addEventListener(AUTHOR_ROUTE_EVENT, ({ detail }) => {
    if (!detail.preparing || includePreparation) listener(detail.pathname);
  }, { signal });
}

function notifyAuthorRoute(pathname: string, preparing = false) {
  window.dispatchEvent(new CustomEvent<AuthorRoute>(AUTHOR_ROUTE_EVENT, { detail: { pathname, preparing } }));
}

export function bindPage(
  selector: string, bind: (page: HTMLElement) => () => void, { waitForLoad = false } = {},
) {
  let page: HTMLElement | null = null;
  let dispose: (() => void) | undefined;

  function unbind() {
    dispose?.();
    dispose = undefined;
    page = null;
  }

  function refresh() {
    const next = document.querySelector<HTMLElement>(selector);
    if (next === page) return;
    unbind();
    page = next;
    if (page) dispose = bind(page);
  }

  document.addEventListener('astro:before-swap', unbind);
  document.addEventListener('astro:page-load', refresh);
  if (!waitForLoad || document.readyState === 'complete') refresh();
}

let installed = false;
type Transition = 'home-about' | 'about-home' | 'language' | 'section-open' | 'section-close' | 'section-next' | 'section-prev';
type AboutScroll = { left: number; top: number; anchorIndex: number; anchorTop: number; atBottom: boolean };
const ABOUT_SCROLL_ANCHORS = '[data-about-rich-text], [data-about-scroll-anchor], .github-widget, [data-about-globe]';
const DURATION_PROP = '--route-transition-duration';
const HEADER_BOTTOM_PROP = '--about-header-bottom';
const ROUTE_CLEANUP_DELAY_MS = 80;

function scrollAnchors(page: HTMLElement) {
  return page.querySelectorAll<HTMLElement>(ABOUT_SCROLL_ANCHORS);
}

function captureAboutScroll(page: HTMLElement): AboutScroll {
  const top = scrollY;
  const maxScroll = document.documentElement.scrollHeight - document.documentElement.clientHeight;
  let anchorIndex = -1;
  let anchorTop = Infinity;
  if (top > 0) {
    scrollAnchors(page).forEach((anchor, index) => {
      if (getComputedStyle(anchor).position === 'fixed') return;
      const bounds = anchor.getBoundingClientRect();
      if (Math.abs(bounds.top) >= Math.abs(anchorTop)) return;
      anchorIndex = index;
      anchorTop = bounds.top;
    });
  }
  return { left: scrollX, top, anchorIndex, anchorTop, atBottom: top > 0 && maxScroll - top <= 1 };
}

function restoreAboutScroll(page: HTMLElement, position: AboutScroll) {
  const anchor = scrollAnchors(page)[position.anchorIndex];
  const top = position.atBottom
    ? document.documentElement.scrollHeight
    : anchor ? scrollY + anchor.getBoundingClientRect().top - position.anchorTop : position.top;
  window.scrollTo({ left: position.left, top, behavior: 'instant' });
}

function durationMs(transition: Transition) {
  if (matchMedia(REDUCED_MOTION_QUERY).matches) return 0;
  if (transition === 'language') return 220;
  const mobile = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
  if (transition === 'section-open' || transition === 'section-close') return mobile ? 490 : 620;
  if (transition === 'section-next' || transition === 'section-prev') return mobile ? 340 : 420;
  return mobile ? 800 : 1200;
}

function routeTransition(fromPath: string, toPath: string): Transition | undefined {
  if (isHomePath(fromPath) && isAboutPath(toPath)) return 'home-about';
  if (isAboutPath(fromPath) && isHomePath(toPath)) return 'about-home';
  const from = localPath(fromPath, DEFAULT_LOCALE);
  const to = localPath(toPath, DEFAULT_LOCALE);
  if (from === to) return localeFromPath(fromPath) !== localeFromPath(toPath) ? 'language' : undefined;

  const origin = projectIndex(from);
  const destination = projectIndex(to);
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
  notifyAuthorRoute(pathname);
}

export function installRouteMotion() {
  if (installed) return;
  installed = true;
  let cleanupTimer = 0;
  let sequence = 0;
  let aboutExit: AboutExit | undefined;
  let transitionDone: Promise<void> | undefined;
  let aboutScroll: AboutScroll | undefined;
  let animateAuthor: ReturnType<typeof captureAuthor> | undefined;
  let displayedPath = location.pathname;
  let preparingRoute = false;
  const authorAnimations = new Set<Animation>();
  syncAuthorRoute(displayedPath);
  if (document.readyState === 'complete') warmAuthorRoute();

  function clearTransition() {
    clearTimeout(cleanupTimer);
    aboutScroll = undefined;
    delete document.documentElement.dataset.routeTransition;
    document.documentElement.style.removeProperty(DURATION_PROP);
  }

  function cancelAboutExit() {
    aboutExit?.cancel();
    aboutExit = undefined;
  }

  document.addEventListener('astro:before-preparation', event => {
    const preparation = event as TransitionBeforePreparationEvent;
    const { to, from, signal, loader } = preparation;
    const navId = ++sequence;
    cancelAboutExit();
    clearTransition();
    preparingRoute = true;
    transitionDone = undefined;
    animateAuthor = undefined;
    const transition = routeTransition(from.pathname, to.pathname);
    if (transition) {
      document.documentElement.dataset.routeTransition = transition;
      document.documentElement.style.setProperty(DURATION_PROP, `${durationMs(transition)}ms`);
    }
    function rollback() {
      if (navId !== sequence) return;
      cancelAboutExit();
      clearTransition();
      preparingRoute = false;
      animateAuthor = undefined;
      syncAuthorRoute(displayedPath);
    }

    signal.addEventListener('abort', rollback, { once: true });
    if (transition === 'home-about' || transition === 'about-home') {
      if (transition === 'home-about' && durationMs(transition) > 0) notifyAuthorRoute(to.pathname, true);
      preparation.loader = async () => {
        if (transition === 'about-home') {
          aboutExit = startAboutExit(() => {
            if (navId !== sequence) return;
            aboutExit = undefined;
            clearTransition();
          });
        }
        try {
          if (!(await loadWarmAuthorRoute(preparation)) && !signal.aborted) await loader();
        } catch (error) {
          rollback();
          throw error;
        }
        if (!signal.aborted && (preparation.defaultPrevented || routeTransition(from.pathname, preparation.to.pathname) !== transition)) {
          rollback();
        }
      };
    } else {
      syncAuthorRoute(to.pathname);
    }
  });

  document.addEventListener('astro:before-swap', event => {
    const swapEvent = event as TransitionBeforeSwapEvent;
    const destination = swapEvent.newDocument;
    const destinationAbout = destination.querySelector<HTMLElement>('[data-about-page]');
    const currentRoot = document.documentElement;
    const destinationRoot = destination.documentElement;
    const transition = currentRoot.dataset.routeTransition as Transition | undefined;
    if (transition === 'section-close') {
      destination.body.dataset.returnSection = localPath(swapEvent.from.pathname, DEFAULT_LOCALE);
    }
    if (transition) {
      destinationRoot.dataset.routeTransition = transition;
      destinationRoot.style.setProperty(
        DURATION_PROP,
        currentRoot.style.getPropertyValue(DURATION_PROP),
      );
    }
    if (transition === 'home-about' || transition === 'about-home') {
      if (durationMs(transition) > 0) animateAuthor = captureAuthor();
      void swapEvent.viewTransition.ready.catch(() => {});
      swapEvent.viewTransition.skipTransition();
    } else if (transition) {
      transitionDone = swapEvent.viewTransition.finished;
    }
    if (transition === 'home-about' || transition === 'language') {
      destination.querySelector('[data-about-reveal-pending]')?.removeAttribute('data-about-reveal-pending');
    }
    if (transition === 'language') {
      const sourceAbout = document.querySelector<HTMLElement>('[data-about-page]');
      if (sourceAbout && destinationAbout && swapEvent.navigationType !== 'traverse') {
        aboutScroll = captureAboutScroll(sourceAbout);
        // Keep the content offset stable until the destination measures its header.
        const headerBottom = sourceAbout.style.getPropertyValue(HEADER_BOTTOM_PROP);
        if (headerBottom) destinationAbout.style.setProperty(HEADER_BOTTOM_PROP, headerBottom);
      }
    }
    destinationRoot.dataset.authorRoute = destinationAbout ? 'about' : 'home';
    if (aboutExit) {
      const exit = aboutExit;
      exit.beforeSwap();
      const navId = sequence;
      const originalSwap = swapEvent.swap;
      // Astro invokes swap synchronously and does not await an async override.
      swapEvent.swap = () => {
        originalSwap();
        if (navId === sequence) exit.afterSwap();
      };
    }
  }, { capture: true });

  document.addEventListener('astro:page-load', () => {
    if (preparingRoute) return;
    syncAuthorRoute(location.pathname);
    warmAuthorRoute();
    const navId = sequence;
    const transition = document.documentElement.dataset.routeTransition as Transition | undefined;
    if (!transition || transition === 'about-home') return;
    const cleanup = () => { if (navId === sequence) clearTransition(); };
    if (transitionDone) {
      void transitionDone.then(cleanup, cleanup);
      return;
    }
    clearTimeout(cleanupTimer);
    cleanupTimer = window.setTimeout(cleanup, durationMs(transition) + ROUTE_CLEANUP_DELAY_MS);
  });

  document.addEventListener('astro:after-swap', () => {
    preparingRoute = false;
    if (aboutScroll) {
      const page = document.querySelector<HTMLElement>('[data-about-page]');
      if (page) restoreAboutScroll(page, aboutScroll);
      aboutScroll = undefined;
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
    displayedPath = location.pathname;
    syncAuthorRoute(displayedPath);
  }, { capture: true });
}
