import { isHomePath } from './locale';
import { REDUCED_MOTION_QUERY } from './media-queries';

// Each stage is its start time in milliseconds after the assets are ready.
export const HOME_INTRO_STAGE = {
  loading: 0,
  heading: 50,
  actions: 230,
  stack: 280,
  activeCard: 420,
  indicators: 990,
} as const;
const INTRO_DURATION_MS = 1280;

type HomeIntroStage = typeof HOME_INTRO_STAGE[keyof typeof HOME_INTRO_STAGE];
export type HomeIntroSnapshot = Readonly<{ stage: HomeIntroStage; playing: boolean }>;
type HomeIntroListener = (snapshot: HomeIntroSnapshot) => void;

declare global {
  interface Window {
    __anekoInitialEntry?: 'home' | 'inner';
  }
}

const loading: HomeIntroSnapshot = { stage: HOME_INTRO_STAGE.loading, playing: true };
const complete: HomeIntroSnapshot = { stage: HOME_INTRO_STAGE.indicators, playing: false };
const listeners = new Set<HomeIntroListener>();
let snapshot: HomeIntroSnapshot | undefined;
let started = false;

export function getHomeIntroSnapshot(): HomeIntroSnapshot {
  if (typeof window === 'undefined') return loading;
  return snapshot ??= window.__anekoInitialEntry !== 'inner' && isHomePath(location.pathname) ? loading : complete;
}

function publish(next: HomeIntroSnapshot) {
  snapshot = next;
  listeners.forEach(listener => listener(next));
}

export function subscribeHomeIntro(listener: HomeIntroListener, signal?: AbortSignal) {
  const unsubscribe = () => listeners.delete(listener);
  listeners.add(listener);
  signal?.addEventListener('abort', unsubscribe, { once: true });
  listener(getHomeIntroSnapshot());
  return unsubscribe;
}

export function startHomeIntro(animate = true) {
  if (started || !getHomeIntroSnapshot().playing) return;
  started = true;
  if (!animate || !isHomePath(location.pathname) || matchMedia(REDUCED_MOTION_QUERY).matches) {
    return publish(complete);
  }
  const events = new AbortController();
  const timers = Object.values(HOME_INTRO_STAGE).filter(stage => stage > 0).map(stage =>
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
