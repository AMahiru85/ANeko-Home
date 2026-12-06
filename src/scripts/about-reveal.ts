type LineItem = { kind: 'node'; node: HTMLElement } | { kind: 'break'; blankLines: number };
type RevealState = {
  element: HTMLElement;
  fragments: HTMLElement[];
  hasPlayed: boolean;
  tracks: HTMLElement[];
  animations: Animation[];
};

const LINE_REVEAL_OPTIONS = { duration: 550, easing: 'cubic-bezier(.215,.61,.355,1)', fill: 'both' } as const;
const LINE_STAGGER_MS = 55;
const HIDDEN_LINE_TRANSFORM = 'translateY(100%)';

export function setupAboutReveals(root: HTMLElement) {
  let isDisposed = false;
  let resizeFrame = 0;
  const states = [...root.querySelectorAll<HTMLElement>('[data-about-rich-text]')].map((element): RevealState => ({
    element,
    fragments: [...element.children].map((fragment) => fragment.cloneNode(true) as HTMLElement),
    hasPlayed: false,
    tracks: [],
    animations: [],
  }));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const chineseSegmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
    : undefined;
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const state = states.find((block) => block.element === entry.target);
      if (state) revealLines(state);
      observer.unobserve(entry.target);
    });
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });

  function revealLines(state: RevealState) {
    if (state.hasPlayed || isDisposed) return;
    state.hasPlayed = true;
    state.tracks.forEach((track, lineIndex) => {
      track.style.willChange = 'transform';
      const animation = track.animate([{ transform: HIDDEN_LINE_TRANSFORM }, { transform: 'translateY(0em)' }], {
        ...LINE_REVEAL_OPTIONS,
        delay: lineIndex * LINE_STAGGER_MS,
      });
      state.animations.push(animation);
      void animation.finished.then(() => { track.style.willChange = ''; }, () => {});
    });
  }

  function layoutLines(state: RevealState, isInitialLayout: boolean) {
    const { element } = state;
    const segmenter = element.closest('[lang]')?.getAttribute('lang') === 'zh-CN' ? chineseSegmenter : undefined;
    state.animations.forEach((animation) => animation.cancel());
    state.animations = [];
    const lineItems: LineItem[] = [];
    const measurementContent = document.createDocumentFragment();
    for (const fragment of state.fragments) {
      if (fragment.tagName === 'A' || fragment.classList.contains('about-phrase')) {
        const node = fragment.cloneNode(true) as HTMLElement;
        node.style.whiteSpace = 'nowrap';
        measurementContent.append(node);
        lineItems.push({ kind: 'node', node });
        continue;
      }
      const text = fragment.textContent ?? '';
      const tokens = segmenter
        ? Array.from(segmenter.segment(text), ({ segment }) => segment)
        : text.split(/(\n+|[^\S\n]+)/).filter(Boolean);
      for (const token of tokens) {
        if (/^\n+$/.test(token)) {
          lineItems.push({ kind: 'break', blankLines: token.length - 1 });
          for (let index = 0; index < token.length; index++) measurementContent.append(document.createElement('br'));
        } else {
          const node = fragment.cloneNode(false) as HTMLElement;
          node.textContent = token;
          if (!/^[^\S\n]+$/.test(token)) node.style.whiteSpace = 'nowrap';
          lineItems.push({ kind: 'node', node });
          measurementContent.append(node);
        }
      }
    }
    element.replaceChildren(measurementContent);

    // Group the rendered tokens by their measured line before adding the animation wrappers.
    const lines: (HTMLElement[] | number)[] = [];
    let currentLine: HTMLElement[] = [];
    let lineTop: number | undefined;
    function finishLine() {
      if (currentLine.length) lines.push(currentLine);
      currentLine = [];
      lineTop = undefined;
    }
    for (const item of lineItems) {
      if (item.kind === 'break') {
        finishLine();
        if (item.blankLines) lines.push(item.blankLines);
        continue;
      }
      const nodeTop = item.node.offsetTop;
      if (lineTop !== undefined && Math.abs(nodeTop - lineTop) > 1) finishLine();
      lineTop ??= nodeTop;
      currentLine.push(item.node);
    }
    finishLine();

    state.tracks = [];
    const revealContent = document.createDocumentFragment();
    for (const line of lines) {
      if (typeof line === 'number') {
        const spacer = document.createElement('span');
        spacer.className = 'about-line-spacer';
        spacer.setAttribute('aria-hidden', 'true');
        spacer.style.height = `${line * 1.2}em`;
        revealContent.append(spacer);
        continue;
      }
      const clip = document.createElement('span');
      const track = document.createElement('span');
      clip.className = 'about-line-clip';
      track.className = 'about-line-track';
      track.append(...line);
      clip.append(track);
      revealContent.append(clip);
      state.tracks.push(track);
      if (!state.hasPlayed) track.style.transform = HIDDEN_LINE_TRANSFORM;
    }
    element.replaceChildren(revealContent);
    if (state.hasPlayed) return;
    const bounds = element.getBoundingClientRect();
    if (isInitialLayout && bounds.bottom > 0 && bounds.top < window.innerHeight) revealLines(state);
    else observer.observe(element);
  }

  function scheduleLineLayout() {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (!isDisposed && !reducedMotion.matches) states.forEach((state) => layoutLines(state, false));
    });
  }

  async function prepareReveals() {
    try {
      if (reducedMotion.matches) return;
      await document.fonts.ready;
      if (isDisposed || reducedMotion.matches) return;

      // Once the text is visible, leave it visible even if the fonts arrived late.
      const firstBlock = states[0]?.element;
      if (!root.hasAttribute('data-about-reveal-pending') || !firstBlock || getComputedStyle(firstBlock).visibility !== 'hidden') return;
      states.forEach((state) => layoutLines(state, true));
      window.addEventListener('resize', scheduleLineLayout);
    } finally {
      root.removeAttribute('data-about-reveal-pending');
    }
  }

  void prepareReveals();
  return () => {
    if (isDisposed) return;
    isDisposed = true;
    observer.disconnect();
    cancelAnimationFrame(resizeFrame);
    window.removeEventListener('resize', scheduleLineLayout);
    states.forEach((state) => {
      // The outgoing page remains visible during its route fade. Keep each
      // line at its current position when its entrance animation is cancelled.
      const transforms = state.tracks.map((track) => getComputedStyle(track).transform);
      state.animations.forEach((animation) => animation.cancel());
      state.tracks.forEach((track, index) => { track.style.transform = transforms[index] || ''; });
    });
  };
}
