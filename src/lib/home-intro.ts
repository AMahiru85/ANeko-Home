import { isHomePath } from './locale';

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

const HOME_INTRO_TIMING = {
  heading: 50,
  actions: 230,
  stack: 280,
  activeCard: 420,
  indicators: 990,
  complete: 1280,
} as const;

declare global {
  interface Window {
    __gabrielInitialPathname?: string;
  }
}

let homeIntroController: HomeIntroController | undefined;

function createHomeIntroController(): HomeIntroController {
  const entryPath = window.__gabrielInitialPathname ?? location.pathname;
  const isInitialHome = isHomePath(entryPath) && isHomePath(location.pathname);
  const listeners = new Set<HomeIntroListener>();
  const timers = new Set<number>();
  let started = !isInitialHome;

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

  function schedule(milliseconds: number, callback: () => void) {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      callback();
    }, milliseconds);
    timers.add(timer);
  }

  function play() {
    schedule(HOME_INTRO_TIMING.heading, () => publish(HOME_INTRO_STAGE.heading, true));
    schedule(HOME_INTRO_TIMING.actions, () => publish(HOME_INTRO_STAGE.actions, true));
    schedule(HOME_INTRO_TIMING.stack, () => publish(HOME_INTRO_STAGE.stack, true));
    schedule(HOME_INTRO_TIMING.activeCard, () => publish(HOME_INTRO_STAGE.activeCard, true));
    schedule(HOME_INTRO_TIMING.indicators, () => publish(HOME_INTRO_STAGE.indicators, true));
    schedule(HOME_INTRO_TIMING.complete, finish);
  }

  const controller: HomeIntroController = {
    snapshot: Object.freeze({
      stage: isInitialHome ? HOME_INTRO_STAGE.loading : HOME_INTRO_STAGE.indicators,
      playing: isInitialHome,
    }),
    listeners,
    start(animate = true) {
      if (started) return;
      started = true;
      if (!animate || !isHomePath(location.pathname) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
