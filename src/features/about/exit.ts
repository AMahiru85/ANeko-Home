import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../../lib/media-queries';

type InlineStyleSnapshot = [property: string, value: string, priority: string][];
type ElementStyleSnapshot = { element: HTMLElement; styleAttribute: string | null };

export type AboutExit = {
  beforeSwap: () => void;
  afterSwap: () => void;
  cancel: () => void;
};

const CONTENT_FADE_OPTIONS = { duration: 120, easing: 'ease-out', fill: 'both' } as const;
const CONTENT_PREPARE_OPACITY = .72;
const GLOBE_FADE_OPTIONS = { duration: 480, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' } as const;
const GLOBE_EXIT_SCALE = '.92';

function captureInlineStyles(element: HTMLElement, properties: string[]): InlineStyleSnapshot {
  return properties.map((property) => [
    property,
    element.style.getPropertyValue(property),
    element.style.getPropertyPriority(property),
  ]);
}

function restoreInlineStyles(element: HTMLElement, snapshot: InlineStyleSnapshot) {
  for (const [property, value, priority] of snapshot) {
    if (value) element.style.setProperty(property, value, priority);
    else element.style.removeProperty(property);
  }
}

function restoreAttribute(element: HTMLElement, name: string, value: string | null) {
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

function moveElement(parent: HTMLElement, element: HTMLElement, before: ChildNode | null = null) {
  const moveBefore = (parent as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void }).moveBefore;
  if (moveBefore && element.isConnected) moveBefore.call(parent, element, before);
  else parent.insertBefore(element, before);
}

function pinElementToBounds(element: HTMLElement, bounds: DOMRect) {
  Object.assign(element.style, {
    position: 'fixed', top: `${bounds.top}px`, left: `${bounds.left}px`, right: 'auto', bottom: 'auto',
    width: `${bounds.width}px`, height: `${bounds.height}px`, margin: '0', transform: 'none',
    zIndex: '10', pointerEvents: 'none',
  });
}

// Keep the persisted canvas in place while Astro swaps the surrounding page.
export function startAboutExit(onComplete: () => void): AboutExit {
  const page = document.querySelector<HTMLElement>('[data-about-page]');
  const globeSlot = document.querySelector<HTMLElement>('[data-about-globe]');
  const globeCanvas = globeSlot?.querySelector<HTMLCanvasElement>('.travel-globe');
  const globeCaption = globeSlot?.querySelector<HTMLElement>(':scope > span');
  const globeSlotParent = globeSlot?.parentElement;
  const globeSlotNextSibling = globeSlot?.nextSibling;
  const globeSlotStyle = globeSlot?.getAttribute('style') ?? null;
  const captionStyles = globeCaption ? captureInlineStyles(globeCaption, ['display']) : [];
  const pageStyle = page?.getAttribute('style') ?? null;
  const pageWasInert = page?.inert ?? false;
  const pageAriaHidden = page?.getAttribute('aria-hidden') ?? null;
  const canvasStyles = globeCanvas ? captureInlineStyles(globeCanvas, ['opacity', 'scale', 'transition', 'will-change']) : [];
  const prefersReducedMotion = matchMedia(REDUCED_MOTION_QUERY).matches;
  const isDesktop = !matchMedia(MOBILE_VIEWPORT_QUERY).matches;
  let contentAnimation: Animation | undefined;
  let globeBounds: DOMRect | undefined;
  let globeAnimation: Animation | undefined;
  let globePlaceholder: HTMLDivElement | undefined;
  let globePreloadSnapshot: ElementStyleSnapshot | undefined;
  let hasSwapped = false;
  let isStopped = false;
  let hasGlobeFinished = prefersReducedMotion || !globeCanvas;

  function restoreGlobePreloadStyle() {
    if (globePreloadSnapshot) {
      restoreAttribute(globePreloadSnapshot.element, 'style', globePreloadSnapshot.styleAttribute);
    }
  }

  function finishWhenReady() {
    if (isStopped || !hasSwapped || !hasGlobeFinished) return;
    isStopped = true;
    globeSlot?.remove();
    restoreGlobePreloadStyle();
    // The scene owns the magnetic translate, so restore only the fade properties.
    if (globeCanvas) restoreInlineStyles(globeCanvas, canvasStyles);
    globeAnimation?.cancel();
    onComplete();
  }

  function startGlobeExit() {
    if (!globeSlot) return;
    globeBounds = globeSlot.getBoundingClientRect();
    if (!isDesktop) {
      // Keep the globe's space until swap so removing it cannot cut the mobile
      // scroll range short and shift the outgoing text.
      const { height, marginTop, marginBottom } = getComputedStyle(globeSlot);
      globePlaceholder = document.createElement('div');
      Object.assign(globePlaceholder.style, { height, marginTop, marginBottom });
      globeSlot.before(globePlaceholder);
    }
    pinElementToBounds(globeSlot, globeBounds);
    globeSlot.style.animation = 'none';
    moveElement(document.body, globeSlot);
    if (globeCaption) globeCaption.style.display = 'none';
    if (!globeCanvas) return;
    const canvasComputedStyle = getComputedStyle(globeCanvas);
    const startFrame: Keyframe = { opacity: canvasComputedStyle.opacity };
    const endFrame: Keyframe = { opacity: 0 };
    if (isDesktop) {
      startFrame.scale = canvasComputedStyle.scale === 'none' ? '1' : canvasComputedStyle.scale;
      endFrame.scale = GLOBE_EXIT_SCALE;
    }
    globeCanvas.style.transition = 'none';
    globeCanvas.style.willChange = isDesktop ? 'opacity, scale' : 'opacity';
    globeCanvas.style.opacity = '0';
    if (isDesktop) globeCanvas.style.scale = GLOBE_EXIT_SCALE;
    globeAnimation = globeCanvas.animate([startFrame, endFrame], GLOBE_FADE_OPTIONS);
    void globeAnimation.finished.then(() => {
      hasGlobeFinished = true;
      finishWhenReady();
    }, () => {});
  }

  if (page) {
    page.inert = true;
    page.setAttribute('aria-hidden', 'true');
    page.style.pointerEvents = 'none';
    if (!prefersReducedMotion) {
      // Give immediate feedback while keeping the content readable during a slow load.
      const opacity = Number(getComputedStyle(page).opacity);
      contentAnimation = page.animate(
        [{ opacity }, { opacity: Math.min(opacity, CONTENT_PREPARE_OPACITY) }],
        CONTENT_FADE_OPTIONS,
      );
    }
  }

  return {
    beforeSwap() {
      if (!isStopped && !prefersReducedMotion) startGlobeExit();
    },
    afterSwap() {
      if (isStopped) return;
      hasSwapped = true;
      contentAnimation?.cancel();
      globePlaceholder?.remove();
      if (!hasGlobeFinished && globeBounds) {
        const globePreload = document.querySelector<HTMLElement>('.travel-preload');
        if (globePreload) {
          globePreloadSnapshot = { element: globePreload, styleAttribute: globePreload.getAttribute('style') };
          pinElementToBounds(globePreload, globeBounds);
          Object.assign(globePreload.style, { opacity: '1', overflow: 'visible', animation: 'none' });
        }
      }
      finishWhenReady();
    },
    cancel() {
      if (isStopped) return;
      isStopped = true;
      contentAnimation?.cancel();
      globeAnimation?.cancel();
      if (hasSwapped) {
        globeSlot?.remove();
        restoreGlobePreloadStyle();
      } else {
        if (page) {
          restoreAttribute(page, 'style', pageStyle);
          page.inert = pageWasInert;
          restoreAttribute(page, 'aria-hidden', pageAriaHidden);
        }
        if (globeSlot && globeBounds && globeSlotParent) {
          const restoreBefore = globeSlotNextSibling?.parentNode === globeSlotParent ? globeSlotNextSibling : null;
          moveElement(globeSlotParent, globeSlot, restoreBefore);
          restoreAttribute(globeSlot, 'style', globeSlotStyle);
        }
        if (globeCaption) restoreInlineStyles(globeCaption, captionStyles);
      }
      globePlaceholder?.remove();
      if (globeCanvas) restoreInlineStyles(globeCanvas, canvasStyles);
    },
  };
}
