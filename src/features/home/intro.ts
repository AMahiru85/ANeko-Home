import { isHomePath } from '../../lib/locale';
import { REDUCED_MOTION_QUERY } from '../../lib/media-queries';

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

export function startIntro(animate = true) {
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
