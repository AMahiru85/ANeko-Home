export type Locale = 'en' | 'zh-CN';
export const DEFAULT_LOCALE: Locale = 'zh-CN';
const EN_SUFFIX = '/en';

function trimSlash(pathname: string) {
  return pathname.replace(/\/+$/, '');
}

export function localeFromPath(pathname: string): Locale {
  return trimSlash(pathname).endsWith(EN_SUFFIX) ? 'en' : DEFAULT_LOCALE;
}

function basePath(pathname: string) {
  const trimmed = trimSlash(pathname);
  return trimmed.endsWith(EN_SUFFIX) ? trimmed.slice(0, -EN_SUFFIX.length) : trimmed;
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
