import { HOME_INTRO_STAGE, subscribeHomeIntro } from './home-intro';
import { REDUCED_MOTION_QUERY } from './media-queries';

export function bindHomeHeader(root: HTMLElement) {
  const reducedMotionQuery = matchMedia(REDUCED_MOTION_QUERY);

  function syncAboutLink() {
    const canOpenAbout = root.dataset.homeActionsState !== 'waiting';
    const aboutLink = root.querySelector<HTMLAnchorElement>('[data-home-about-link]');
    if (aboutLink) {
      aboutLink.tabIndex = canOpenAbout ? 0 : -1;
      aboutLink.style.pointerEvents = canOpenAbout ? '' : 'none';
    }
  }

  const unsubscribe = subscribeHomeIntro(({ playing, stage }) => {
    const isAnimating = playing && !reducedMotionQuery.matches;
    root.dataset.homeHeadingState = !isAnimating ? 'ready' : stage >= HOME_INTRO_STAGE.heading ? 'entering' : 'waiting';
    root.dataset.homeActionsState = !isAnimating ? 'ready' : stage >= HOME_INTRO_STAGE.actions ? 'entering' : 'waiting';
    syncAboutLink();
  });

  // Vue can replace the slotted link during hydration.
  const hydrationObserver = new MutationObserver(syncAboutLink);
  hydrationObserver.observe(root, { childList: true, subtree: true });
  return () => {
    unsubscribe();
    hydrationObserver.disconnect();
    delete root.dataset.homeActionsState;
    syncAboutLink();
  };
}
