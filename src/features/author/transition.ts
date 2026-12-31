const TARGETS = [
  '.intro-actions, .about-author-actions',
  '.language-picker',
  // The heading belongs to Home only and fades in when returning from About.
  '[data-home-heading]',
] as const;
const TRANSITION = { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' } as const;
const POSITION_TOLERANCE_PX = .5;

function measureTarget(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element || element.getClientRects().length === 0) return;
  const bounds = element.getBoundingClientRect();
  const isVisible = bounds.width > 0 && bounds.height > 0
    && bounds.bottom > 0 && bounds.top < innerHeight
    && bounds.right > 0 && bounds.left < innerWidth;
  return { element, bounds, isVisible, opacity: getComputedStyle(element).opacity };
}

export function captureAuthor() {
  const originMeasurements = TARGETS.map(measureTarget);
  return () => {
    // Measure the destination after Astro restores the destination scroll position.
    const destinationMeasurements = TARGETS.map(measureTarget);
    return destinationMeasurements.flatMap((destination, index) => {
      if (!destination?.isVisible) return [];
      const origin = originMeasurements[index];
      if (!origin?.isVisible) {
        return [destination.element.animate([{ opacity: 0 }, { opacity: destination.opacity }], TRANSITION)];
      }

      const offsetX = origin.bounds.left - destination.bounds.left;
      const offsetY = origin.bounds.top - destination.bounds.top;
      if (Math.abs(offsetX) < POSITION_TOLERANCE_PX && Math.abs(offsetY) < POSITION_TOLERANCE_PX
        && origin.opacity === destination.opacity) return [];

      return [destination.element.animate([
        { translate: `${offsetX}px ${offsetY}px`, opacity: origin.opacity },
        { translate: '0px 0px', opacity: destination.opacity },
      ], TRANSITION)];
    });
  };
}
