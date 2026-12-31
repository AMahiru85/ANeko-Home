import { isHomePath } from '../../navigation/paths';
import { bindPage } from '../../navigation/transitions';
import { REDUCED_MOTION_QUERY } from '../../lib/media-queries';
import { preloadPlane } from '../travel/plane';

// Each stage is its start time in milliseconds after the assets are ready.
export const INTRO_STAGE = {
  loading: 0,
  heading: 50,
  actions: 230,
  stack: 280,
  activeCard: 420,
  indicators: 990,
} as const;
const INTRO_DURATION_MS = 1280;

type IntroStage = typeof INTRO_STAGE[keyof typeof INTRO_STAGE];
export type IntroState = Readonly<{ stage: IntroStage; playing: boolean }>;
type IntroListener = (snapshot: IntroState) => void;

declare global {
  interface Window {
    __anekoInitialEntry?: 'home' | 'inner';
  }
}

const loading: IntroState = { stage: INTRO_STAGE.loading, playing: true };
const complete: IntroState = { stage: INTRO_STAGE.indicators, playing: false };
const listeners = new Set<IntroListener>();
let snapshot: IntroState | undefined;
let started = false;

export function getIntro(): IntroState {
  if (typeof window === 'undefined') return loading;
  return snapshot ??= window.__anekoInitialEntry !== 'inner' && isHomePath(location.pathname) ? loading : complete;
}

function publish(next: IntroState) {
  snapshot = next;
  listeners.forEach(listener => listener(next));
}

export function onIntro(listener: IntroListener, signal?: AbortSignal) {
  const unsubscribe = () => listeners.delete(listener);
  listeners.add(listener);
  signal?.addEventListener('abort', unsubscribe, { once: true });
  listener(getIntro());
  return unsubscribe;
}

function startIntro(animate = true) {
  if (started || !getIntro().playing) return;
  started = true;
  if (!animate || !isHomePath(location.pathname) || matchMedia(REDUCED_MOTION_QUERY).matches) {
    return publish(complete);
  }
  const events = new AbortController();
  const timers = Object.values(INTRO_STAGE).filter(stage => stage > 0).map(stage =>
    window.setTimeout(() => publish({ stage, playing: true }), stage));
  function finish() {
    events.abort();
    timers.forEach(timer => window.clearTimeout(timer));
    publish(complete);
  }
  timers.push(window.setTimeout(finish, INTRO_DURATION_MS));
  document.addEventListener('astro:before-swap', finish, { signal: events.signal });
  window.addEventListener('pagehide', finish, { signal: events.signal });
}

function waitForPageLoad(signal: AbortSignal) {
  if (document.readyState === 'complete') return Promise.resolve();
  return new Promise<void>(resolve => window.addEventListener('load', () => resolve(), { once: true, signal }));
}

function waitForHomeIslands(signal: AbortSignal) {
  const pending = [...document.querySelectorAll('astro-island[client="load"][ssr]')];
  return Promise.all(pending.map(island => new Promise<void>((resolve, reject) => {
    island.addEventListener('astro:hydrate', () => resolve(), { once: true, signal });
    island.addEventListener('astro:hydration-error', () => reject(new Error('Home component could not load')), {
      once: true,
      signal,
    });
  })));
}

async function loadHome(signal: AbortSignal, onProgress: (percent: number) => void) {
  const controller = new AbortController();
  const pending = AbortSignal.any([signal, controller.signal]);
  let onAbort: () => void = () => {};

  try {
    const abort = new Promise<never>((_, reject) => {
      onAbort = () => reject(pending.reason);
      if (pending.aborted) onAbort();
      else pending.addEventListener('abort', onAbort, { once: true });
    });
    const assets = [
      waitForPageLoad(pending),
      waitForHomeIslands(pending),
      document.fonts.ready,
      preloadPlane(),
    ];
    let loaded = 0;
    const pageReady = Promise.all(assets.map(async asset => {
      await asset;
      if (!pending.aborted) onProgress(Math.floor(++loaded * 100 / assets.length));
    }));
    await Promise.race([pageReady, abort]);
  } finally {
    pending.removeEventListener('abort', onAbort);
    controller.abort();
  }
}

export function initHome() {
  bindPage('[data-home-header]', root => {
    const reduced = matchMedia(REDUCED_MOTION_QUERY);

    function syncAboutLink() {
      const canOpenAbout = root.dataset.homeActionsState !== 'waiting';
      const aboutLink = root.querySelector<HTMLAnchorElement>('[data-home-about-link]');
      if (aboutLink) {
        aboutLink.tabIndex = canOpenAbout ? 0 : -1;
        aboutLink.style.pointerEvents = canOpenAbout ? '' : 'none';
      }
    }

    const unsubscribe = onIntro(({ playing, stage }) => {
      const isAnimating = playing && !reduced.matches;
      root.dataset.homeHeadingState = !isAnimating ? 'ready' : stage >= INTRO_STAGE.heading ? 'entering' : 'waiting';
      root.dataset.homeActionsState = !isAnimating ? 'ready' : stage >= INTRO_STAGE.actions ? 'entering' : 'waiting';
      syncAboutLink();
    });

    // Vue can replace the slotted link during hydration.
    const hydrationObserver = new MutationObserver(syncAboutLink);
    hydrationObserver.observe(root, { childList: true, subtree: true });
    return () => {
      unsubscribe();
      hydrationObserver.disconnect();
      delete root.dataset.homeActionsState;
      syncAboutLink();
    };
  });

  if (document.documentElement.dataset.homeLoadState === 'loading') {
    const controller = new AbortController();
    const progress = document.querySelector('[data-home-loading-percent]');
    const cancelLoading = () => {
      controller.abort();
      delete document.documentElement.dataset.homeLoadState;
      startIntro(false);
    };
    document.addEventListener('astro:before-swap', cancelLoading, { once: true });
    void loadHome(controller.signal, percent => {
      if (!progress) return;
      const value = String(percent);
      progress.textContent = value;
      progress.setAttribute('aria-valuenow', value);
    }).then(() => {
      if (controller.signal.aborted) return;
      document.removeEventListener('astro:before-swap', cancelLoading);
      delete document.documentElement.dataset.homeLoadState;
      startIntro();
    }, () => {
      if (!controller.signal.aborted) document.documentElement.dataset.homeLoadState = 'failed';
    });
  }
}
