export type Language = 'en' | 'zh-CN';
export const DEFAULT_LANGUAGE: Language = 'zh-CN';
const ENGLISH_PATH_SUFFIX = '/en';

function trimTrailingSlash(pathname: string) {
  return pathname.replace(/\/+$/, '');
}

export function languageFromPath(pathname: string): Language {
  return trimTrailingSlash(pathname).endsWith(ENGLISH_PATH_SUFFIX) ? 'en' : DEFAULT_LANGUAGE;
}

function unlocalizedPath(pathname: string) {
  const trimmed = trimTrailingSlash(pathname);
  return trimmed.endsWith(ENGLISH_PATH_SUFFIX) ? trimmed.slice(0, -ENGLISH_PATH_SUFFIX.length) : trimmed;
}

export function localizedPath(pathname: string, locale: Language) {
  const path = unlocalizedPath(pathname);
  return locale === 'en' ? `${path}${ENGLISH_PATH_SUFFIX}/` : `${path}/`;
}

export function isHomePath(pathname: string) {
  return unlocalizedPath(pathname) === '';
}

export function isAboutPath(pathname: string) {
  return unlocalizedPath(pathname) === '/about';
}
