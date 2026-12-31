import { MOBILE_QUERY } from '../../lib/media-queries';

type AboutScroll = { left: number; top: number; anchorIndex: number; anchorTop: number; atBottom: boolean };
const SCROLL_ANCHORS = '[data-about-rich-text], [data-about-scroll-anchor], .github-widget, [data-about-globe]';
export const HEADER_BOTTOM = '--about-header-bottom';

function scrollAnchors(page: HTMLElement) {
  return page.querySelectorAll<HTMLElement>(SCROLL_ANCHORS);
}

export function captureAboutScroll(page: HTMLElement): AboutScroll {
  const top = scrollY;
  const maxScroll = document.documentElement.scrollHeight - document.documentElement.clientHeight;
  let anchorIndex = -1;
  let anchorTop = Infinity;
  if (top > 0) {
    scrollAnchors(page).forEach((anchor, index) => {
      if (getComputedStyle(anchor).position === 'fixed') return;
      const bounds = anchor.getBoundingClientRect();
      if (Math.abs(bounds.top) >= Math.abs(anchorTop)) return;
      anchorIndex = index;
      anchorTop = bounds.top;
    });
  }
  return { left: scrollX, top, anchorIndex, anchorTop, atBottom: top > 0 && maxScroll - top <= 1 };
}

export function restoreAboutScroll(page: HTMLElement, saved: AboutScroll) {
  const anchor = scrollAnchors(page)[saved.anchorIndex];
  const top = saved.atBottom
    ? document.documentElement.scrollHeight
    : anchor ? scrollY + anchor.getBoundingClientRect().top - saved.anchorTop : saved.top;
  window.scrollTo({ left: saved.left, top, behavior: 'instant' });
}

const RESTORE_MS = 2_000;

function restoreTravelScroll(page: HTMLElement, top: number) {
  const input = new AbortController();
  const observer = new ResizeObserver(applyScroll);
  let frame = 0;
  const timeout = window.setTimeout(stop, RESTORE_MS);

  function stop() {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    observer.disconnect();
    input.abort();
  }

  function applyScroll() {
    window.scrollTo({ top, behavior: 'instant' });
    if (Math.abs(scrollY - top) <= 1) stop();
  }

  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const) {
    window.addEventListener(event, stop, { passive: true, signal: input.signal });
  }
  // The GitHub island can expand the page after Astro has restored navigation.
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      observer.observe(page);
      applyScroll();
    });
  });
  return stop;
}

export function bindAboutScroll(page: HTMLElement, top?: number) {
  const cancelRestore = top === undefined ? undefined : restoreTravelScroll(page, top);
  let frame = 0;
  const header = document.querySelector<HTMLElement>('[data-about-author]');
  function measureHeader() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!header || matchMedia(MOBILE_QUERY).matches) return;
      const anchors = header.querySelectorAll<HTMLElement>('[data-about-header-anchor]');
      let bottom = 0;
      for (const anchor of anchors) {
        bottom = Math.max(bottom, anchor.getBoundingClientRect().bottom + window.scrollY);
      }
      const offset = `${Math.ceil(bottom)}px`;
      if (page.style.getPropertyValue(HEADER_BOTTOM) === offset) return;
      const root = document.documentElement;
      const maxScrollY = root.scrollHeight - root.clientHeight;
      const wasAtBottom = scrollY > 0 && maxScrollY - scrollY <= 1;
      page.style.setProperty(HEADER_BOTTOM, offset);
      if (wasAtBottom) window.scrollTo({ top: root.scrollHeight, behavior: 'instant' });
    });
  }
  const observer = new ResizeObserver(measureHeader);
  if (header) observer.observe(header);
  window.addEventListener('resize', measureHeader);
  measureHeader();
  return () => {
    cancelRestore?.();
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('resize', measureHeader);
  };
}
