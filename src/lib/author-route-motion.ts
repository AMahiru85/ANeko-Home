type AuthorTransitionTarget = {
  selector: string;
  scalesText: boolean;
};

const AUTHOR_TRANSITION_TARGETS: AuthorTransitionTarget[] = [
  { selector: '.intro-title-mask', scalesText: true },
  { selector: '.intro-subtitle-mask', scalesText: true },
  { selector: '.intro-actions, .about-author-actions', scalesText: false },
  { selector: '.language-picker', scalesText: false },
];
const AUTHOR_TRANSITION_OPTIONS = { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' } as const;

function measureTarget({ selector, scalesText }: AuthorTransitionTarget) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element || element.getClientRects().length === 0) return;
  const bounds = element.getBoundingClientRect();
  const textElement = element.firstElementChild;
  const renderedFontSize = scalesText && textElement && element.offsetWidth
    ? Number.parseFloat(getComputedStyle(textElement).fontSize) * (bounds.width / element.offsetWidth)
    : 1;
  const isVisible = bounds.width > 0 && bounds.height > 0
    && bounds.bottom > 0 && bounds.top < innerHeight
    && bounds.right > 0 && bounds.left < innerWidth;
  return { element, bounds, renderedFontSize, isVisible };
}

export function captureAuthorTransition() {
  const originMeasurements = AUTHOR_TRANSITION_TARGETS.map(measureTarget);
  return () => {
    // Measure the destination after Astro restores the destination scroll position.
    const destinationMeasurements = AUTHOR_TRANSITION_TARGETS.map(measureTarget);
    return destinationMeasurements.flatMap((destination, index) => {
      if (!destination?.isVisible) return [];
      const origin = originMeasurements[index];
      if (!origin?.isVisible) {
        return [destination.element.animate([{ opacity: 0 }, { opacity: 1 }], AUTHOR_TRANSITION_OPTIONS)];
      }

      const offsetX = origin.bounds.left - destination.bounds.left;
      const offsetY = origin.bounds.top - destination.bounds.top;
      const scale = origin.renderedFontSize / destination.renderedFontSize;
      if (Math.abs(offsetX) < .5 && Math.abs(offsetY) < .5 && Math.abs(scale - 1) < .01) return [];

      return [destination.element.animate([
        { translate: `${offsetX}px ${offsetY}px`, scale, transformOrigin: 'top left' },
        { translate: '0px 0px', scale: 1, transformOrigin: 'top left' },
      ], AUTHOR_TRANSITION_OPTIONS)];
    });
  };
}
