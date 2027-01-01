import { REDUCED_MOTION_QUERY } from '../../lib/media-queries';

const REVEALS = '[data-about-reveal]';
const PENDING = 'data-about-reveal-pending';
const WAITING = 'data-about-reveal-waiting';
const MOTION = { duration: 550, easing: 'cubic-bezier(.215,.61,.355,1)', fill: 'both' } as const;
const LINE_STAGGER = 55;
const BLOCK_STAGGER = 260;
const MAX_BLOCK_DELAY = BLOCK_STAGGER * 4;

function splitLines(element: HTMLElement) {
  const lines: { top: number; parts: ChildNode[] }[] = [];
  const lineGap = Number.parseFloat(getComputedStyle(element).lineHeight) / 2;
  const range = document.createRange();

  function append(top: number, part: ChildNode) {
    const last = lines.at(-1);
    if (last && Math.abs(top - last.top) < lineGap) last.parts.push(part);
    else lines.push({ top, parts: [part] });
  }

  // Measure the existing wrap, rather than changing the way words break to animate them.
  for (const part of element.childNodes) {
    const inline = part instanceof HTMLElement;
    if (!inline && !(part instanceof Text)) continue;
    if (!inline) range.selectNodeContents(part);
    const rects = [...(inline ? part.getClientRects() : range.getClientRects())].filter(rect => rect.width);
    if (!rects.length) continue;
    if (rects.every(rect => Math.abs(rect.top - rects[0].top) < lineGap)) {
      append(rects[0].top, part);
      continue;
    }

    const node = inline ? part.firstChild : part;
    // Preserve links and inline formatting as single interactive elements.
    if (!(node instanceof Text) || (inline && (part.childNodes.length !== 1 || part.matches('a, .about-phrase')))) return [];
    const text = node.data;
    let start = 0;
    let end = 0;
    let top: number | undefined;

    function appendPart(y: number, stop: number) {
      const piece = part.cloneNode(false) as ChildNode;
      piece.textContent = text.slice(start, stop);
      append(y, piece);
      start = stop;
    }

    for (const char of text) {
      const offset = end;
      end += char.length;
      range.setStart(node, offset);
      range.setEnd(node, end);
      const rect = range.getClientRects()[0];
      if (!rect?.width) continue;
      if (top === undefined || Math.abs(rect.top - top) >= lineGap) {
        if (top !== undefined) appendPart(top, offset);
        top = rect.top;
      }
    }
    if (top !== undefined) appendPart(top, end);
  }

  return lines.map(({ parts }) => parts);
}

export function bindReveals(page: HTMLElement, { enabled = true } = {}) {
  const reducedMotion = matchMedia(REDUCED_MOTION_QUERY);
  if (!enabled || !page.hasAttribute(PENDING) || reducedMotion.matches || typeof IntersectionObserver !== 'function'
    || typeof Element.prototype.animate !== 'function') {
    page.removeAttribute(PENDING);
    return () => {};
  }

  const width = document.documentElement.clientWidth;
  const waiting = new Set<HTMLElement>();
  const running = new Map<HTMLElement, { content?: ChildNode[]; animations: Animation[] }>();
  let stopped = false;
  let frame = 0;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) reveal(entry.target as HTMLElement);
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });

  function show(element: HTMLElement) {
    if (waiting.delete(element)) observer.unobserve(element);
    element.removeAttribute(WAITING);
    const run = running.get(element);
    if (!run) return;
    running.delete(element);
    run.animations.forEach(animation => animation.cancel());
    if (run.content) element.replaceChildren(...run.content);
  }

  function play(element: HTMLElement, animations: Animation[], content?: ChildNode[]) {
    running.set(element, { content, animations });
    void Promise.all(animations.map(animation => animation.finished)).then(() => show(element), () => {});
  }

  function fade(element: HTMLElement, delay: number) {
    play(element, [element.animate([{ opacity: 0 }, { opacity: 1 }], { ...MOTION, delay })]);
  }

  function reveal(element: HTMLElement, delay = 0) {
    if (!waiting.delete(element)) return;
    observer.unobserve(element);
    element.removeAttribute(WAITING);
    if (element.dataset.aboutReveal === 'block') {
      play(element, [element.animate(
        [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { ...MOTION, delay },
      )]);
      return;
    }
    const lines = splitLines(element);
    if (!lines.length) return fade(element, delay);

    const content = Array.from(element.childNodes);
    const height = element.getBoundingClientRect().height;
    const tracks: HTMLElement[] = [];
    element.replaceChildren(...lines.map(parts => {
      const clip = document.createElement('span');
      const track = document.createElement('span');
      clip.className = 'about-line-clip';
      track.className = 'about-line-track';
      track.append(...parts);
      clip.append(track);
      tracks.push(track);
      return clip;
    }));
    if (Math.abs(element.getBoundingClientRect().height - height) > 1) {
      element.replaceChildren(...content);
      return fade(element, delay);
    }

    const animations = tracks.map((track, index) => track.animate(
      [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }],
      { ...MOTION, delay: delay + index * LINE_STAGGER },
    ));
    play(element, animations, content);
  }

  function prepare() {
    const blocks = [...page.querySelectorAll<HTMLElement>(REVEALS)].filter(block => block.getClientRects().length);
    // Keep the content visible if a slow font already outlasted the initial concealment.
    if (!blocks.length || getComputedStyle(blocks[0]).visibility !== 'hidden') return stop();
    const visible = new Map<Element, HTMLElement[]>();
    for (const block of blocks) {
      const { top, bottom } = block.getBoundingClientRect();
      waiting.add(block);
      block.setAttribute(WAITING, '');
      if (top < innerHeight && bottom > 0) {
        const group = block.closest('li') ?? block;
        const siblings = visible.get(group);
        if (siblings) siblings.push(block);
        else visible.set(group, [block]);
      } else observer.observe(block);
    }
    page.removeAttribute(PENDING);
    const step = Math.min(BLOCK_STAGGER, MAX_BLOCK_DELAY / Math.max(1, visible.size - 1));
    [...visible.values()].forEach((group, index) => group.forEach(block => reveal(block, index * step)));
  }

  function onFocus(event: FocusEvent) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const block = target.closest<HTMLElement>(REVEALS);
    if (!block || (!waiting.has(block) && !running.has(block))) return;
    show(block);
    if (target.isConnected && document.activeElement !== target) target.focus({ preventScroll: true });
  }

  function onResize() {
    if (document.documentElement.clientWidth !== width) stop();
  }

  function onMotionChange(event: MediaQueryListEvent) {
    if (event.matches) stop();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    page.removeAttribute(PENDING);
    waiting.forEach(show);
    running.forEach((_, element) => show(element));
    page.removeEventListener('focusin', onFocus);
    window.removeEventListener('resize', onResize);
    reducedMotion.removeEventListener('change', onMotionChange);
  }

  page.addEventListener('focusin', onFocus);
  window.addEventListener('resize', onResize);
  reducedMotion.addEventListener('change', onMotionChange);
  void document.fonts.ready.then(() => {
    if (!stopped) frame = requestAnimationFrame(prepare);
  }, stop);
  return stop;
}
