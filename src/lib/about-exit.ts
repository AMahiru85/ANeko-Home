type InlineStyleSnapshot = [property: string, value: string, priority: string][];

export type AboutExit = {
  beforeSwap: () => void;
  afterSwap: () => void;
  cancel: () => void;
};

const CONTENT_FADE_OPTIONS = { easing: 'ease-out', fill: 'both' } as const;
const CONTENT_PREPARE_DURATION = 120;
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
  const slotParent = globeSlot?.parentElement;
  const slotNextSibling = globeSlot?.nextSibling ?? null;
  const slotStyle = globeSlot?.getAttribute('style') ?? null;
  const captionStyles = globeCaption ? captureInlineStyles(globeCaption, ['display']) : [];
  const pageStyle = page?.getAttribute('style') ?? null;
  const pageWasInert = page?.inert ?? false;
  const pageAriaHidden = page?.getAttribute('aria-hidden') ?? null;
  const canvasStyles = globeCanvas ? captureInlineStyles(globeCanvas, ['opacity', 'scale', 'transition', 'will-change']) : [];
  const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isDesktop = innerWidth > 768;
  let contentAnimation: Animation | undefined;
  let globeBounds: DOMRect | undefined;
  let globeAnimation: Animation | undefined;
  let globePlaceholder: HTMLDivElement | undefined;
  let preloadSnapshot: { element: HTMLElement; style: string | null } | undefined;
  let hasSwapped = false;
  let isStopped = false;
  let hasGlobeFinished = !globeCanvas;

  function restorePreloadStyle() {
    if (preloadSnapshot) {
      restoreAttribute(preloadSnapshot.element, 'style', preloadSnapshot.style);
    }
  }

  function finishWhenReady() {
    if (isStopped || !hasSwapped || !hasGlobeFinished) return;
    isStopped = true;
    globeSlot?.remove();
    restorePreloadStyle();
    // The scene owns the magnetic translate, so restore only the fade properties.
    if (globeCanvas) restoreInlineStyles(globeCanvas, canvasStyles);
    globeAnimation?.cancel();
    onComplete();
  }

  function fadeContent(targetOpacity: number, duration: number) {
    if (prefersReducedMotion || !page) return;
    const opacity = Number(getComputedStyle(page).opacity);
    contentAnimation?.cancel();
    contentAnimation = page.animate(
      [{ opacity }, { opacity: Math.min(opacity, targetOpacity) }],
      { ...CONTENT_FADE_OPTIONS, duration },
    );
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
    globeAnimation = globeCanvas.animate([startFrame, endFrame], {
      ...GLOBE_FADE_OPTIONS,
      duration: prefersReducedMotion ? 0 : GLOBE_FADE_OPTIONS.duration,
    });
    void globeAnimation.finished.then(() => {
      hasGlobeFinished = true;
      finishWhenReady();
    }, () => {});
  }

  if (page) {
    page.inert = true;
    page.setAttribute('aria-hidden', 'true');
    page.style.pointerEvents = 'none';
  }
  // Give immediate feedback while keeping the content readable during a slow load.
  fadeContent(.72, CONTENT_PREPARE_DURATION);

  return {
    beforeSwap() {
      if (!isStopped && !prefersReducedMotion) startGlobeExit();
      else hasGlobeFinished = true;
    },
    afterSwap() {
      if (isStopped) return;
      hasSwapped = true;
      contentAnimation?.cancel();
      globePlaceholder?.remove();
      if (!hasGlobeFinished && globeBounds) {
        const preload = document.querySelector<HTMLElement>('.travel-preload');
        if (preload) {
          preloadSnapshot = { element: preload, style: preload.getAttribute('style') };
          pinElementToBounds(preload, globeBounds);
          Object.assign(preload.style, { opacity: '1', overflow: 'visible', animation: 'none' });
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
        restorePreloadStyle();
      } else {
        if (page) {
          restoreAttribute(page, 'style', pageStyle);
          page.inert = pageWasInert;
          restoreAttribute(page, 'aria-hidden', pageAriaHidden);
        }
        if (globeSlot && globeBounds && slotParent) {
          moveElement(slotParent, globeSlot, slotNextSibling?.parentNode === slotParent ? slotNextSibling : null);
          restoreAttribute(globeSlot, 'style', slotStyle);
        }
        if (globeCaption) restoreInlineStyles(globeCaption, captionStyles);
      }
      globePlaceholder?.remove();
      if (globeCanvas) restoreInlineStyles(globeCanvas, canvasStyles);
    },
  };
}
