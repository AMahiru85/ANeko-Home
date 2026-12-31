import { projectIndex } from '../data/projects.ts';

export type Locale = 'en' | 'zh-CN';
export const DEFAULT_LOCALE: Locale = 'zh-CN';
const EN_SUFFIX = '/en';

function trimPath(path: string) {
  return path.replace(/\/+$/, '');
}

export function pathLocale(pathname: string): Locale {
  return trimPath(pathname).endsWith(EN_SUFFIX) ? 'en' : DEFAULT_LOCALE;
}

function basePath(pathname: string) {
  const path = trimPath(pathname);
  return path.endsWith(EN_SUFFIX) ? path.slice(0, -EN_SUFFIX.length) : path;
}

export function localPath(pathname: string, locale: Locale) {
  const path = basePath(pathname);
  return locale === 'en' ? `${path}${EN_SUFFIX}/` : `${path}/`;
}

export function isHomePath(pathname: string) {
  return basePath(pathname) === '';
}

export function isAboutPath(pathname: string) {
  return basePath(pathname) === '/about';
}

export type Transition = 'home-about' | 'about-home' | 'language' | 'section-open' | 'section-close' | 'section-next' | 'section-prev';

export function transitionFor(fromPath: string, toPath: string): Transition | undefined {
  const from = localPath(fromPath, DEFAULT_LOCALE);
  const to = localPath(toPath, DEFAULT_LOCALE);
  if (from === '/' && to === '/about/') return 'home-about';
  if (from === '/about/' && to === '/') return 'about-home';
  if (from === to) return pathLocale(fromPath) !== pathLocale(toPath) ? 'language' : undefined;

  const origin = projectIndex(from);
  const target = projectIndex(to);
  if (from === '/' && target >= 0) return 'section-open';
  if (to === '/' && origin >= 0) return 'section-close';
  if (origin >= 0 && origin === target) {
    // Article detail sits one step deeper than its archive.
    return to.startsWith(from) ? 'section-next' : 'section-prev';
  }
}
