import type { TransitionBeforePreparationEvent } from 'astro:transitions/client';
import { isAboutPath, isHomePath, localeFromPath, localPath } from '../../lib/locale';

const STYLESHEET = 'link[rel="stylesheet"][href]';
const MAX_AGE_MS = 60_000;
const pages = new Map<string, { expires: number; ready: Promise<Document | undefined> }>();
const styleLoads = new WeakMap<HTMLLinkElement, Promise<boolean>>();

function readPage(path: string) {
  const cached = pages.get(path);
  if (cached && cached.expires > Date.now()) return cached.ready;

  // A regular same-origin request also works when the edge declines browser prefetches.
  const ready = fetch(path, { mode: 'same-origin' }).then(async response => {
    if (!response.ok || response.redirected || !response.headers.get('content-type')?.startsWith('text/html')) return;
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (!page.head.querySelector('meta[name="astro-view-transitions-enabled"]')) return;
    const content = isAboutPath(path) ? '[data-about-page]' : '[data-home-header]';
    if (!page.body.querySelector(content)) return;
    page.querySelectorAll('noscript').forEach(node => node.remove());
    return page;
  }).catch(() => undefined);

  pages.set(path, { expires: Date.now() + MAX_AGE_MS, ready });
  void ready.then(page => {
    if (!page && pages.get(path)?.ready === ready) pages.delete(path);
  });
  return ready;
}

async function preloadStyles(page: Document, path: string) {
  const present = [...document.head.querySelectorAll<HTMLLinkElement>(STYLESHEET)];
  const preloads = [...document.head.querySelectorAll<HTMLLinkElement>('link[data-author-style]')];
  const base = new URL(path, location.origin);
  const ready = await Promise.all([...page.head.querySelectorAll<HTMLLinkElement>(STYLESHEET)].map(sheet => {
    const href = sheet.getAttribute('href');
    if (!href) return false;
    const url = new URL(href, base);
    if (present.some(link => link.href === url.href)) return true;
    if (url.origin !== base.origin) return false;
    const existing = preloads.find(link => link.href === url.href);
    if (existing) return styleLoads.get(existing) ?? false;

    const link = sheet.cloneNode() as HTMLLinkElement;
    link.rel = 'preload';
    link.as = 'style';
    link.href = url.href;
    link.dataset.authorStyle = '';
    const loaded = new Promise<boolean>(resolve => {
      link.addEventListener('load', () => resolve(true), { once: true });
      link.addEventListener('error', () => {
        link.remove();
        resolve(false);
      }, { once: true });
    });
    styleLoads.set(link, loaded);
    document.head.append(link);
    return loaded;
  }));
  return ready.every(Boolean);
}

export function warmAuthorRoute() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (import.meta.env.DEV || connection?.saveData) return;
  const source = location.pathname;
  const target = isHomePath(source) ? '/about' : isAboutPath(source) ? '/' : undefined;
  if (!target) return;
  const path = localPath(target, localeFromPath(source));

  const warm = async () => {
    if (location.pathname !== source || document.hidden) return;
    const page = await readPage(path);
    if (page && location.pathname === source) await preloadStyles(page, path);
  };
  const schedule = () => { void warm().catch(() => {}); };
  if (window.requestIdleCallback) window.requestIdleCallback(schedule);
  else window.setTimeout(schedule, 0);
}

export async function loadWarmAuthorRoute(event: TransitionBeforePreparationEvent) {
  const { to, signal } = event;
  const cached = pages.get(to.pathname);
  if (signal.aborted || to.search || event.formData || !cached || cached.expires <= Date.now()) return false;

  const listener = new AbortController();
  try {
    const aborted = new Promise<undefined>(resolve => {
      signal.addEventListener('abort', () => resolve(undefined), { once: true, signal: listener.signal });
    });
    const prepared = cached.ready.then(async page => {
      if (page && !signal.aborted && await preloadStyles(page, to.pathname)) return page;
    });
    const page = await Promise.race([prepared, aborted]);
    if (!page || signal.aborted) return false;
    // Astro mutates the incoming document when transferring persisted elements.
    event.newDocument = page.cloneNode(true) as Document;
    return true;
  } catch {
    return false;
  } finally {
    listener.abort();
  }
}
