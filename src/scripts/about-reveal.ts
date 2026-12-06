import { REDUCED_MOTION_QUERY } from '../lib/media-queries';

type RevealBlock = {
  element: HTMLElement;
  tokens: HTMLElement[];
  hasRevealed: boolean;
  lineTracks: HTMLElement[];
  animations: Animation[];
};

const LINE_REVEAL_OPTIONS = { duration: 550, easing: 'cubic-bezier(.215,.61,.355,1)', fill: 'both' } as const;
const LINE_STAGGER_MS = 55;
const HIDDEN_LINE_TRANSFORM = 'translateY(100%)';
const REVEAL_PENDING_ATTRIBUTE = 'data-about-reveal-pending';
const SAME_LINE_TOLERANCE_PX = 1;

function createTextTokens(element: HTMLElement, chineseSegmenter?: Intl.Segmenter) {
  const segmenter = element.closest('[lang]')?.getAttribute('lang') === 'zh-CN' ? chineseSegmenter : undefined;
  return Array.from(element.querySelectorAll<HTMLElement>(':scope > span')).flatMap((fragment) => {
    if (fragment.classList.contains('about-phrase')) return [fragment];

    const text = fragment.textContent ?? '';
    const words = segmenter
      ? Array.from(segmenter.segment(text), ({ segment }) => segment)
      : text.split(/(\s+)/).filter(Boolean);
    return words.map((word) => {
      const token = fragment.cloneNode(false) as HTMLElement;
      token.textContent = word;
      if (word.trim()) token.style.whiteSpace = 'nowrap';
      return token;
    });
  });
}

export function setupAboutReveals(page: HTMLElement) {
  const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
  if (!page.hasAttribute(REVEAL_PENDING_ATTRIBUTE) || reducedMotion.matches) {
    page.removeAttribute(REVEAL_PENDING_ATTRIBUTE);
    return () => {};
  }

  let isDisposed = false;
  let lineLayoutFrameId = 0;
  const revealBlocks = new Map<Element, RevealBlock>();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const block = revealBlocks.get(entry.target);
      if (block) revealLines(block);
      observer.unobserve(entry.target);
    }
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });

  function revealLines(block: RevealBlock) {
    if (block.hasRevealed || isDisposed) return;
    block.hasRevealed = true;
    block.lineTracks.forEach((lineTrack, lineIndex) => {
      lineTrack.style.willChange = 'transform';
      const animation = lineTrack.animate([{ transform: HIDDEN_LINE_TRANSFORM }, { transform: 'translateY(0em)' }], {
        ...LINE_REVEAL_OPTIONS,
        delay: lineIndex * LINE_STAGGER_MS,
      });
      block.animations.push(animation);
      void animation.finished.then(() => { lineTrack.style.willChange = ''; }, () => {});
    });
  }

  function layoutLines(block: RevealBlock, isInitialLayout: boolean) {
    const { element, tokens } = block;
    block.animations.forEach((animation) => animation.cancel());
    block.animations = [];
    element.replaceChildren(...tokens);

    // Group the rendered tokens by their measured line before adding the animation wrappers.
    const lines: HTMLElement[][] = [];
    let lineTokens: HTMLElement[] = [];
    let lineTop: number | undefined;
    for (const token of tokens) {
      const tokenTop = token.offsetTop;
      if (lineTop === undefined || Math.abs(tokenTop - lineTop) > SAME_LINE_TOLERANCE_PX) {
        lineTokens = [];
        lines.push(lineTokens);
        lineTop = tokenTop;
      }
      lineTokens.push(token);
    }

    block.lineTracks = [];
    const lineClips = lines.map((line) => {
      const lineClip = document.createElement('span');
      const lineTrack = document.createElement('span');
      lineClip.className = 'about-line-clip';
      lineTrack.className = 'about-line-track';
      lineTrack.append(...line);
      lineClip.append(lineTrack);
      block.lineTracks.push(lineTrack);
      if (!block.hasRevealed) lineTrack.style.transform = HIDDEN_LINE_TRANSFORM;
      return lineClip;
    });
    element.replaceChildren(...lineClips);
    if (block.hasRevealed) return;
    const bounds = element.getBoundingClientRect();
    if (isInitialLayout && bounds.bottom > 0 && bounds.top < window.innerHeight) revealLines(block);
    else observer.observe(element);
  }

  function scheduleLineLayout() {
    cancelAnimationFrame(lineLayoutFrameId);
    lineLayoutFrameId = requestAnimationFrame(() => {
      if (!isDisposed && !reducedMotion.matches) revealBlocks.forEach((block) => layoutLines(block, false));
    });
  }

  async function prepareReveals() {
    try {
      await document.fonts.ready;
      if (isDisposed || reducedMotion.matches) return;

      // Once the text is visible, leave it visible even if the fonts arrived late.
      const textBlocks = page.querySelectorAll<HTMLElement>('[data-about-rich-text]');
      const firstBlock = textBlocks[0];
      if (!page.hasAttribute(REVEAL_PENDING_ATTRIBUTE) || !firstBlock || getComputedStyle(firstBlock).visibility !== 'hidden') return;

      const chineseSegmenter = typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
        : undefined;
      for (const element of textBlocks) {
        const block: RevealBlock = {
          element,
          tokens: createTextTokens(element, chineseSegmenter),
          hasRevealed: false,
          lineTracks: [],
          animations: [],
        };
        revealBlocks.set(element, block);
        layoutLines(block, true);
      }
      window.addEventListener('resize', scheduleLineLayout);
    } finally {
      page.removeAttribute(REVEAL_PENDING_ATTRIBUTE);
    }
  }

  void prepareReveals();
  return () => {
    if (isDisposed) return;
    isDisposed = true;
    observer.disconnect();
    cancelAnimationFrame(lineLayoutFrameId);
    window.removeEventListener('resize', scheduleLineLayout);
    revealBlocks.forEach((block) => {
      // The outgoing page remains visible during its route fade. Keep each
      // line at its current position when its entrance animation is cancelled.
      const transforms = block.lineTracks.map((lineTrack) => getComputedStyle(lineTrack).transform);
      block.animations.forEach((animation) => animation.cancel());
      block.lineTracks.forEach((lineTrack, index) => { lineTrack.style.transform = transforms[index]; });
    });
  };
}
