import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from 'astro:transitions/client';
import { DEFAULT_LANGUAGE, isAboutPath, isHomePath, languageFromPath, localizedPath } from './locale';
import { startAboutExit, type AboutExit } from './about-exit';
import { captureAuthorTransition } from './author-route-motion';

let routeMotionInstalled = false;
type RouteTransition = 'home-about' | 'about-home' | 'language';
type AboutScrollPosition = { left: number; top: number; anchorIndex: number; anchorTop: number; atBottom: boolean };

function getAboutScrollAnchors(page: HTMLElement) {
  return [...page.querySelectorAll<HTMLElement>('[data-about-rich-text], .github-widget, [data-about-globe]')];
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
  return { left: scrollX, top, anchorIndex, anchorTop, atBottom: top > 0 && maxScroll - top <= 1 };
}

function restoreAboutScroll(page: HTMLElement, position: AboutScrollPosition) {
  const anchor = getAboutScrollAnchors(page)[position.anchorIndex];
  const top = position.atBottom
    ? document.documentElement.scrollHeight
    : anchor ? scrollY + anchor.getBoundingClientRect().top - position.anchorTop : position.top;
  window.scrollTo({ left: position.left, top, behavior: 'instant' });
}

function transitionDuration(transition: RouteTransition) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  if (transition === 'language') return 220;
  return innerWidth > 768 ? 1200 : 800;
}

function getRouteTransition(fromPath: string, toPath: string): RouteTransition | undefined {
  if (isHomePath(fromPath) && isAboutPath(toPath)) return 'home-about';
  if (isAboutPath(fromPath) && isHomePath(toPath)) return 'about-home';
  if (languageFromPath(fromPath) !== languageFromPath(toPath)
    && localizedPath(fromPath, DEFAULT_LANGUAGE) === localizedPath(toPath, DEFAULT_LANGUAGE)) {
    return 'language';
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
  window.dispatchEvent(new CustomEvent('gabriel:author-route', { detail: { pathname } }));
}

export function installRouteMotion() {
  if (routeMotionInstalled) return;
  routeMotionInstalled = true;
  let cleanupTimer = 0;
  let navigationId = 0;
  let aboutExit: AboutExit | undefined;
  let languageTransitionFinished: Promise<void> | undefined;
  let aboutLanguageScroll: AboutScrollPosition | undefined;
  let animateAuthor: ReturnType<typeof captureAuthorTransition> | undefined;
  const authorAnimations = new Set<Animation>();
  syncAuthorRoute(location.pathname);

  function clearTransition() {
    clearTimeout(cleanupTimer);
    aboutLanguageScroll = undefined;
    delete document.documentElement.dataset.routeTransition;
    document.documentElement.style.removeProperty('--route-transition-duration');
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
    languageTransitionFinished = undefined;
    animateAuthor = undefined;
    const transition = getRouteTransition(from.pathname, to.pathname);
    if (transition) {
      document.documentElement.dataset.routeTransition = transition;
      document.documentElement.style.setProperty('--route-transition-duration', transitionDuration(transition) + 'ms');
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
          return;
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
    const transition = document.documentElement.dataset.routeTransition;
    if (transition) {
      destination.documentElement.dataset.routeTransition = transition;
      destination.documentElement.style.setProperty('--route-transition-duration', document.documentElement.style.getPropertyValue('--route-transition-duration'));
    }
    if ((transition === 'home-about' || transition === 'about-home') && transitionDuration(transition) > 0) {
      animateAuthor = captureAuthorTransition();
    }
    if (transition === 'home-about' || transition === 'about-home') {
      void swapEvent.viewTransition.ready.catch(() => {});
      swapEvent.viewTransition.skipTransition();
    }
    if (transition === 'home-about' || transition === 'language') {
      destination.querySelector('[data-about-reveal-pending]')?.removeAttribute('data-about-reveal-pending');
    }
    if (transition === 'language') {
      languageTransitionFinished = swapEvent.viewTransition?.finished;
      const sourceAbout = document.querySelector<HTMLElement>('[data-about-page]');
      if (sourceAbout && destinationAbout && swapEvent.navigationType !== 'traverse') {
        aboutLanguageScroll = captureAboutScroll(sourceAbout);
        // Keep the content offset stable until the destination measures its header.
        const headerBottom = sourceAbout.style.getPropertyValue('--about-header-bottom');
        if (headerBottom) destinationAbout.style.setProperty('--about-header-bottom', headerBottom);
      }
    }
    destination.documentElement.dataset.authorRoute = destinationAbout ? 'about' : 'home';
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
    if (transition === 'language' && languageTransitionFinished) {
      void languageTransitionFinished.then(cleanup, cleanup);
      return;
    }
    clearTimeout(cleanupTimer);
    cleanupTimer = window.setTimeout(cleanup, transitionDuration(transition) + 80);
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
