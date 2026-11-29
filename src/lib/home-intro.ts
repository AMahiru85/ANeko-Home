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
  start: (preview?: HTMLVideoElement) => void;
};

const HOME_INTRO_TIMING = {
  minimumLoad: 1080,
  afterLoad: 180,
  videoDeadline: 3000,
  heading: 80,
  actions: 360,
  stack: 360,
  activeCard: 500,
  indicators: 1260,
  complete: 1920,
} as const;

declare global {
  interface Window {
    __gabrielInitialPathname?: string;
  }
}

let homeIntroController: HomeIntroController | undefined;

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();

  return new Promise(resolve => {
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
}

function waitForPreview(video: HTMLVideoElement | undefined, signal: AbortSignal): Promise<void> {
  if (!video || signal.aborted || video.error || video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const finish = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadeddata', finish);
      video.removeEventListener('canplay', finish);
      video.removeEventListener('error', finish);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, HOME_INTRO_TIMING.videoDeadline);
    video.addEventListener('loadeddata', finish);
    video.addEventListener('canplay', finish);
    video.addEventListener('error', finish);
    signal.addEventListener('abort', finish, { once: true });
  });
}

function createHomeIntroController(): HomeIntroController {
  const entryPath = window.__gabrielInitialPathname ?? location.pathname;
  const isInitialHome = isHomePath(entryPath) && isHomePath(location.pathname);
  const listeners = new Set<HomeIntroListener>();
  const timers = new Set<number>();
  let started = !isInitialHome;
  let abortController: AbortController | undefined;

  function publish(stage: HomeIntroStage, playing: boolean) {
    controller.snapshot = Object.freeze({ stage, playing });
    listeners.forEach(listener => listener(controller.snapshot));
  }

  function finish() {
    abortController?.abort();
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

  async function play(preview: HTMLVideoElement | undefined, signal: AbortSignal) {
    await Promise.all([delay(HOME_INTRO_TIMING.minimumLoad, signal), waitForPreview(preview, signal)]);
    if (signal.aborted) return;

    await delay(HOME_INTRO_TIMING.afterLoad, signal);
    if (signal.aborted) return;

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
    start(preview) {
      if (started) return;
      started = true;
      if (!isHomePath(location.pathname)) {
        finish();
        return;
      }
      abortController = new AbortController();
      document.addEventListener('astro:before-swap', finish, { once: true });
      window.addEventListener('pagehide', finish, { once: true });
      void play(preview, abortController.signal).catch(finish);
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

export function startHomeIntro(preview?: HTMLVideoElement): void {
  getHomeIntroController().start(preview);
}
