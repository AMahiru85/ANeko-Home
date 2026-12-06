import { isHomePath } from './locale';
import { REDUCED_MOTION_QUERY } from './media-queries';

export const HOME_INTRO_STAGE = {
  loading: 0,
  heading: 1,
  actions: 2,
  stack: 3,
  activeCard: 4,
  indicators: 5,
} as const;

type HomeIntroStage = typeof HOME_INTRO_STAGE[keyof typeof HOME_INTRO_STAGE];
export type HomeIntroSnapshot = Readonly<{ stage: HomeIntroStage; playing: boolean }>;
type HomeIntroListener = (snapshot: HomeIntroSnapshot) => void;
type HomeIntroController = {
  snapshot: HomeIntroSnapshot;
  listeners: Set<HomeIntroListener>;
  start: (animate?: boolean) => void;
};

const HOME_INTRO_TIMING_MS = {
  heading: 50,
  actions: 230,
  stack: 280,
  activeCard: 420,
  indicators: 990,
  complete: 1280,
} as const;

declare global {
  interface Window {
    __anekoInitialEntry?: 'home' | 'inner';
  }
}

let homeIntroController: HomeIntroController | undefined;

function createHomeIntroController(): HomeIntroController {
  const isInitialHome = window.__anekoInitialEntry !== 'inner' && isHomePath(location.pathname);
  const listeners = new Set<HomeIntroListener>();
  const timers = new Set<number>();
  let hasStarted = !isInitialHome;

  function publish(stage: HomeIntroStage, playing: boolean) {
    controller.snapshot = Object.freeze({ stage, playing });
    listeners.forEach(listener => listener(controller.snapshot));
  }

  function finish() {
    timers.forEach(timer => window.clearTimeout(timer));
    timers.clear();
    document.removeEventListener('astro:before-swap', finish);
    window.removeEventListener('pagehide', finish);
    publish(HOME_INTRO_STAGE.indicators, false);
  }

  function schedule(delayMs: number, callback: () => void) {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      callback();
    }, delayMs);
    timers.add(timer);
  }

  function play() {
    const stages = ['heading', 'actions', 'stack', 'activeCard', 'indicators'] as const;
    for (const stage of stages) {
      schedule(HOME_INTRO_TIMING_MS[stage], () => publish(HOME_INTRO_STAGE[stage], true));
    }
    schedule(HOME_INTRO_TIMING_MS.complete, finish);
  }

  const controller: HomeIntroController = {
    snapshot: Object.freeze({
      stage: isInitialHome ? HOME_INTRO_STAGE.loading : HOME_INTRO_STAGE.indicators,
      playing: isInitialHome,
    }),
    listeners,
    start(animate = true) {
      if (hasStarted) return;
      hasStarted = true;
      if (!animate || !isHomePath(location.pathname) || matchMedia(REDUCED_MOTION_QUERY).matches) {
        finish();
        return;
      }
      document.addEventListener('astro:before-swap', finish, { once: true });
      window.addEventListener('pagehide', finish, { once: true });
      play();
    },
  };
  return controller;
}

function getHomeIntroController() {
  return homeIntroController ??= createHomeIntroController();
}

export function getHomeIntroSnapshot(): HomeIntroSnapshot {
  return typeof window === 'undefined'
    ? { stage: HOME_INTRO_STAGE.loading, playing: true }
    : getHomeIntroController().snapshot;
}

export function subscribeHomeIntro(listener: HomeIntroListener): () => void {
  const controller = getHomeIntroController();
  controller.listeners.add(listener);
  listener(controller.snapshot);
  return () => controller.listeners.delete(listener);
}

export function startHomeIntro(animate?: boolean): void {
  getHomeIntroController().start(animate);
}
