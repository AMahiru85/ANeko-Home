const originKey = 'gabriel:travel-origin';
const returnKey = 'gabriel:travel-return';
type Origin = { x: number; y: number; scrollY: number; at: number };

export function rememberTravelOrigin(this: HTMLElement) {
  const bounds = this.getBoundingClientRect();
  const origin: Origin = {
    x: (bounds.left + bounds.width / 2) / innerWidth,
    y: (bounds.top + bounds.height / 2) / innerHeight,
    scrollY, at: Date.now(),
  };
  try { sessionStorage.setItem(originKey, JSON.stringify(origin)); } catch {}
}

function readOrigin() {
  try {
    const origin: Origin | null = JSON.parse(sessionStorage.getItem(originKey) ?? 'null');
    if (origin && [origin.x, origin.y, origin.scrollY, origin.at].every(Number.isFinite)) return origin;
  } catch {}
}

export function travelMaskOrigin() {
  const origin = readOrigin();
  if (origin && Date.now() - origin.at < 60_000) return origin;
}

export function markTravelReturn() {
  try { sessionStorage.setItem(returnKey, 'true'); } catch {}
}

export function takeTravelScroll() {
  try {
    if (sessionStorage.getItem(returnKey) !== 'true') return;
    sessionStorage.removeItem(returnKey);
    return readOrigin()?.scrollY;
  } catch {}
}
