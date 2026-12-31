import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from 'astro:transitions/client';
import { DEFAULT_LOCALE, isAboutPath, localPath, transitionFor, type Transition } from './paths';
import { startAboutExit, type AboutExit } from '../features/about/exit';
import { captureAboutScroll, restoreAboutScroll, HEADER_BOTTOM } from '../features/about/scroll';
import { applyPreload, preloadAuthorRoute } from './preload';
import { captureAuthor } from '../features/author/transition';
import { MOBILE_QUERY, REDUCED_MOTION_QUERY } from '../lib/media-queries';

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
const DURATION_PROP = '--route-transition-duration';
const ROUTE_CLEANUP_DELAY_MS = 80;

function duration(transition: Transition) {
  if (matchMedia(REDUCED_MOTION_QUERY).matches) return 0;
  if (transition === 'language') return 220;
  const mobile = matchMedia(MOBILE_QUERY).matches;
  if (transition === 'section-open' || transition === 'section-close') return mobile ? 490 : 620;
  if (transition === 'section-next' || transition === 'section-prev') return mobile ? 340 : 420;
  return mobile ? 800 : 1200;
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
  let aboutScroll: ReturnType<typeof captureAboutScroll> | undefined;
  let animateAuthor: ReturnType<typeof captureAuthor> | undefined;
  let displayedPath = location.pathname;
  let preparingRoute = false;
  const authorAnimations = new Set<Animation>();
  syncAuthorRoute(displayedPath);
  if (document.readyState === 'complete') preloadAuthorRoute();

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
    const transition = transitionFor(from.pathname, to.pathname);
    if (transition) {
      document.documentElement.dataset.routeTransition = transition;
      document.documentElement.style.setProperty(DURATION_PROP, `${duration(transition)}ms`);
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
      if (transition === 'home-about' && duration(transition) > 0) notifyAuthorRoute(to.pathname, true);
      preparation.loader = async () => {
        if (transition === 'about-home') {
          aboutExit = startAboutExit(() => {
            if (navId !== sequence) return;
            aboutExit = undefined;
            clearTransition();
          });
        }
        try {
          if (!(await applyPreload(preparation)) && !signal.aborted) await loader();
        } catch (error) {
          rollback();
          throw error;
        }
        if (!signal.aborted && (preparation.defaultPrevented || transitionFor(from.pathname, preparation.to.pathname) !== transition)) {
          rollback();
        }
      };
    } else {
      syncAuthorRoute(to.pathname);
    }
  });

  document.addEventListener('astro:before-swap', event => {
    const swap = event as TransitionBeforeSwapEvent;
    const next = swap.newDocument;
    const nextAbout = next.querySelector<HTMLElement>('[data-about-page]');
    const currentRoot = document.documentElement;
    const nextRoot = next.documentElement;
    const transition = currentRoot.dataset.routeTransition as Transition | undefined;
    if (transition === 'section-close') {
      next.body.dataset.returnSection = localPath(swap.from.pathname, DEFAULT_LOCALE);
    }
    if (transition) {
      nextRoot.dataset.routeTransition = transition;
      nextRoot.style.setProperty(
        DURATION_PROP,
        currentRoot.style.getPropertyValue(DURATION_PROP),
      );
    }
    if (transition === 'home-about' || transition === 'about-home') {
      if (duration(transition) > 0) animateAuthor = captureAuthor();
      void swap.viewTransition.ready.catch(() => {});
      swap.viewTransition.skipTransition();
    } else if (transition) {
      transitionDone = swap.viewTransition.finished;
    }
    if (transition === 'home-about' || transition === 'language') {
      next.querySelector('[data-about-reveal-pending]')?.removeAttribute('data-about-reveal-pending');
    }
    if (transition === 'language') {
      const sourceAbout = document.querySelector<HTMLElement>('[data-about-page]');
      if (sourceAbout && nextAbout && swap.navigationType !== 'traverse') {
        aboutScroll = captureAboutScroll(sourceAbout);
        // Keep the content offset stable until the destination measures its header.
        const headerBottom = sourceAbout.style.getPropertyValue(HEADER_BOTTOM);
        if (headerBottom) nextAbout.style.setProperty(HEADER_BOTTOM, headerBottom);
      }
    }
    nextRoot.dataset.authorRoute = nextAbout ? 'about' : 'home';
    if (aboutExit) {
      const exit = aboutExit;
      exit.beforeSwap();
      const navId = sequence;
      const originalSwap = swap.swap;
      // Astro invokes swap synchronously and does not await an async override.
      swap.swap = () => {
        originalSwap();
        if (navId === sequence) exit.afterSwap();
      };
    }
  }, { capture: true });

  document.addEventListener('astro:page-load', () => {
    if (preparingRoute) return;
    syncAuthorRoute(location.pathname);
    preloadAuthorRoute();
    const navId = sequence;
    const transition = document.documentElement.dataset.routeTransition as Transition | undefined;
    if (!transition || transition === 'about-home') return;
    const cleanup = () => { if (navId === sequence) clearTransition(); };
    if (transitionDone) {
      void transitionDone.then(cleanup, cleanup);
      return;
    }
    clearTimeout(cleanupTimer);
    cleanupTimer = window.setTimeout(cleanup, duration(transition) + ROUTE_CLEANUP_DELAY_MS);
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
