import { MOBILE_VIEWPORT_QUERY } from './media-queries';

type AuthorTransitionTarget = {
  selector: string;
  measureFontSize?: boolean;
};

const DESKTOP_HEADING_TARGETS: readonly AuthorTransitionTarget[] = [
  { selector: '.intro-title-mask', measureFontSize: true },
  { selector: '.intro-subtitle-mask', measureFontSize: true },
  { selector: '.intro-tagline' },
];
const MOBILE_HEADING_TARGET = { selector: '[data-home-heading]' };
const CONTROL_TARGETS: readonly AuthorTransitionTarget[] = [
  { selector: '.intro-actions, .about-author-actions' },
  { selector: '.language-picker' },
];
const AUTHOR_TRANSITION_OPTIONS = { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' } as const;
const MOBILE_HEADING_PARTS_SELECTOR = 'h1, .intro-sub, .intro-title-mask, .intro-subtitle-mask';
const POSITION_TOLERANCE_PX = .5;
const SCALE_TOLERANCE = .01;

function measureTarget({ selector, measureFontSize }: AuthorTransitionTarget) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element || element.getClientRects().length === 0) return;
  const bounds = element.getBoundingClientRect();
  const textElement = measureFontSize ? element.firstElementChild : null;
  const renderedFontSize = textElement && element.offsetWidth
    ? Number.parseFloat(getComputedStyle(textElement).fontSize) * (bounds.width / element.offsetWidth)
    : 1;
  const isVisible = bounds.width > 0 && bounds.height > 0
    && bounds.bottom > 0 && bounds.top < innerHeight
    && bounds.right > 0 && bounds.left < innerWidth;
  return { element, bounds, renderedFontSize, isVisible, opacity: getComputedStyle(element).opacity };
}

function cloneMobileHeading(heading: HTMLElement) {
  const headingCopy = heading.cloneNode(true) as HTMLElement;
  // The two mobile routes can have different root font sizes.
  headingCopy.style.fontSize = getComputedStyle(heading).fontSize;
  const sourceParts = heading.querySelectorAll<HTMLElement>(MOBILE_HEADING_PARTS_SELECTOR);
  const copiedParts = headingCopy.querySelectorAll<HTMLElement>(MOBILE_HEADING_PARTS_SELECTOR);
  sourceParts.forEach((sourcePart, index) => {
    const { fontSize, paddingBottom } = getComputedStyle(sourcePart);
    const copiedPart = copiedParts[index];
    copiedPart.style.fontSize = fontSize;
    copiedPart.style.paddingBottom = paddingBottom;
  });
  return headingCopy;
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
  const isMobile = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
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
      if (Math.abs(offsetX) < POSITION_TOLERANCE_PX && Math.abs(offsetY) < POSITION_TOLERANCE_PX && Math.abs(scale - 1) < SCALE_TOLERANCE
        && origin.opacity === destination.opacity) return [];

      return [destination.element.animate([
        { translate: `${offsetX}px ${offsetY}px`, scale, transformOrigin: 'top left', opacity: origin.opacity },
        { translate: '0px 0px', scale: 1, transformOrigin: 'top left', opacity: destination.opacity },
      ], AUTHOR_TRANSITION_OPTIONS)];
    });
  };
}
