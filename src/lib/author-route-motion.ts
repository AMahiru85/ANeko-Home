type AuthorTransitionTarget = {
  selector: string;
  scalesText?: boolean;
};

const DESKTOP_HEADING_TARGETS: AuthorTransitionTarget[] = [
  { selector: '.intro-title-mask', scalesText: true },
  { selector: '.intro-subtitle-mask', scalesText: true },
  { selector: '.intro-tagline' },
];
const MOBILE_HEADING_TARGET = { selector: '[data-home-heading]' };
const CONTROL_TARGETS: AuthorTransitionTarget[] = [
  { selector: '.intro-actions, .about-author-actions' },
  { selector: '.language-picker' },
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
  return { element, bounds, renderedFontSize, isVisible, opacity: getComputedStyle(element).opacity };
}

function cloneMobileHeading(heading: HTMLElement) {
  const copy = heading.cloneNode(true) as HTMLElement;
  // The two mobile routes can have different root font sizes.
  copy.style.fontSize = getComputedStyle(heading).fontSize;
  const sourceParts = heading.querySelectorAll<HTMLElement>('h1, .intro-sub, .intro-title-mask, .intro-subtitle-mask');
  const copiedParts = copy.querySelectorAll<HTMLElement>('h1, .intro-sub, .intro-title-mask, .intro-subtitle-mask');
  sourceParts.forEach((part, index) => {
    const style = getComputedStyle(part);
    copiedParts[index].style.fontSize = style.fontSize;
    copiedParts[index].style.paddingBottom = style.paddingBottom;
  });
  return copy;
}

function animateHeadingExit(copy: HTMLElement, bounds: DOMRect, opacity: string) {
  copy.setAttribute('aria-hidden', 'true');
  copy.removeAttribute('data-home-heading');
  copy.removeAttribute('data-about-header-anchor');
  copy.removeAttribute('data-astro-transition-persist');
  copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
  Object.assign(copy.style, {
    position: 'fixed',
    left: `${bounds.left}px`,
    top: `${bounds.top}px`,
    width: `${bounds.width}px`,
    zIndex: '50',
    pointerEvents: 'none',
  });
  document.body.append(copy);
  const animation = copy.animate([
    { opacity, translate: '0 0' },
    { opacity: 0, translate: '0 -8px' },
  ], AUTHOR_TRANSITION_OPTIONS);
  const removeCopy = () => copy.remove();
  void animation.finished.then(removeCopy, removeCopy);
  return animation;
}

export function captureAuthorTransition() {
  const isMobile = matchMedia('(max-width: 768px)').matches;
  const headingTargets = isMobile ? [MOBILE_HEADING_TARGET] : DESKTOP_HEADING_TARGETS;
  const targets = [...headingTargets, ...CONTROL_TARGETS];
  const originMeasurements = targets.map(measureTarget);
  const mobileOrigin = isMobile ? originMeasurements[0] : undefined;
  // The persisted heading is hidden on mobile Home, so keep a visual copy for its exit.
  const exitingHeading = mobileOrigin?.isVisible ? cloneMobileHeading(mobileOrigin.element) : undefined;
  return () => {
    // Measure the destination after Astro restores the destination scroll position.
    const destinationMeasurements = targets.map(measureTarget);
    return destinationMeasurements.flatMap((destination, index) => {
      const origin = originMeasurements[index];
      const isMobileHeading = targets[index] === MOBILE_HEADING_TARGET;
      if (!destination?.isVisible) {
        if (isMobileHeading && exitingHeading && mobileOrigin) {
          return [animateHeadingExit(exitingHeading, mobileOrigin.bounds, mobileOrigin.opacity)];
        }
        return [];
      }
      if (!origin?.isVisible) {
        return [destination.element.animate([
          { opacity: 0, translate: isMobileHeading ? '0 8px' : '0 0' },
          { opacity: destination.opacity, translate: '0 0' },
        ], AUTHOR_TRANSITION_OPTIONS)];
      }

      const offsetX = origin.bounds.left - destination.bounds.left;
      const offsetY = origin.bounds.top - destination.bounds.top;
      const scale = origin.renderedFontSize / destination.renderedFontSize;
      if (Math.abs(offsetX) < .5 && Math.abs(offsetY) < .5 && Math.abs(scale - 1) < .01
        && origin.opacity === destination.opacity) return [];

      return [destination.element.animate([
        { translate: `${offsetX}px ${offsetY}px`, scale, transformOrigin: 'top left', opacity: origin.opacity },
        { translate: '0px 0px', scale: 1, transformOrigin: 'top left', opacity: destination.opacity },
      ], AUTHOR_TRANSITION_OPTIONS)];
    });
  };
}
