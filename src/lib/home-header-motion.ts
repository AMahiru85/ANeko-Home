import { getHomeIntroSnapshot, HOME_INTRO_STAGE, subscribeHomeIntro, type HomeIntroSnapshot } from './home-intro';

const HEADER_EASING = 'cubic-bezier(.32,0,0,1)';

export function bindHomeHeader(root: HTMLElement) {
  const animations = new Map<HTMLElement, Animation>();
  const targets = new Map<HTMLElement, string>();
  const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let previousSnapshot: HomeIntroSnapshot | undefined;

  function animateProperty(element: HTMLElement, property: 'transform' | 'opacity', target: string, duration: number) {
    if (targets.get(element) === target) return;
    targets.set(element, target);
    const from = getComputedStyle(element)[property];
    animations.get(element)?.cancel();
    animations.delete(element);
    element.style[property] = target;
    if (prefersReducedMotion || duration === 0 || from === target) return;

    const animation = element.animate([{ [property]: from }, { [property]: target }], {
      duration,
      easing: HEADER_EASING,
      fill: 'both',
    });
    animations.set(element, animation);
    animation.onfinish = () => {
      if (animations.get(element) !== animation) return;
      animations.delete(element);
      animation.cancel();
    };
  }

  function applySnapshot(snapshot: HomeIntroSnapshot) {
    // Vue hydration can replace slotted controls, so use the current DOM nodes.
    const heading = root.querySelector<HTMLElement>('[data-home-heading]');
    const headingScale = root.querySelector<HTMLElement>('[data-home-heading-scale]');
    const headingOpacity = root.querySelector<HTMLElement>('[data-home-heading-opacity]');
    const aboutButton = root.querySelector<HTMLElement>('[data-home-about-enter]');
    const aboutIcon = root.querySelector<HTMLElement>('[data-home-about-icon]');
    const aboutLink = root.querySelector<HTMLAnchorElement>('[data-home-about-link]');
    if (!heading || !headingScale || !headingOpacity || !aboutButton || !aboutIcon) return;

    const { playing, stage } = snapshot;
    const isMobile = window.innerWidth <= 768;
    const showHeading = !playing || stage >= HOME_INTRO_STAGE.heading;
    const showActions = !playing || stage >= HOME_INTRO_STAGE.actions;
    const buttonTransform = showActions ? 'translateY(0px)' : 'translateY(28px)';
    const buttonOpacity = showActions ? '1' : '0';
    const offset = isMobile && !showHeading
      ? (window.innerHeight - heading.offsetHeight) / 2 - (Number.parseFloat(getComputedStyle(root).paddingTop) || 0)
      : 0;
    const headingTransform = `translateY(${offset}px)`;
    if (!previousSnapshot) {
      headingScale.style.transformOrigin = isMobile && playing ? 'center center' : '100% 100%';
      headingScale.style.transform = playing ? 'scale(.5)' : 'scale(1)';
      headingOpacity.style.opacity = playing ? '0' : '1';
      heading.style.transform = headingTransform;
      aboutButton.style.transform = buttonTransform;
      aboutButton.style.opacity = buttonOpacity;
      aboutIcon.style.transform = playing ? 'translateY(-135%)' : 'translateY(0%)';
    }

    animateProperty(heading, 'transform', headingTransform, isMobile && playing && showHeading ? 1080 : 0);
    animateProperty(headingScale, 'transform', showHeading ? 'scale(1)' : 'scale(.72)', playing ? 1080 : 0);
    animateProperty(headingOpacity, 'opacity', '1', playing ? 1080 : 0);
    animateProperty(aboutButton, 'transform', buttonTransform, playing ? 720 : 0);
    aboutButton.style.opacity = buttonOpacity;
    aboutButton.style.transition = prefersReducedMotion ? 'none' : `opacity .72s ${HEADER_EASING}`;
    animateProperty(aboutIcon, 'transform', showActions ? 'translateY(0%)' : 'translateY(-135%)', playing ? (isMobile ? 800 : 1200) : 0);
    if (aboutLink) {
      aboutLink.tabIndex = showActions ? 0 : -1;
      aboutLink.style.pointerEvents = showActions ? 'auto' : 'none';
    }
    root.dataset.homeHeaderReady = 'true';
    previousSnapshot = snapshot;
  }

  const refresh = () => {
    applySnapshot(previousSnapshot ?? getHomeIntroSnapshot());
  };
  const unsubscribe = subscribeHomeIntro(applySnapshot);
  const hydrationObserver = new MutationObserver(refresh);
  hydrationObserver.observe(root, { childList: true, subtree: true });
  window.addEventListener('resize', refresh);
  return () => {
    unsubscribe();
    hydrationObserver.disconnect();
    window.removeEventListener('resize', refresh);
    animations.forEach(animation => animation.cancel());
  };
}
