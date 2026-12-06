export type Language = 'en' | 'zh-CN';
export const DEFAULT_LANGUAGE: Language = 'zh-CN';
const ENGLISH_PATH_PREFIX = '/en';

function trimTrailingSlash(pathname: string) {
  return pathname.replace(/\/+$/, '');
}

function hasEnglishPrefix(pathname: string) {
  return pathname === ENGLISH_PATH_PREFIX || pathname.startsWith(`${ENGLISH_PATH_PREFIX}/`);
}

export function languageFromPath(pathname: string): Language {
  return hasEnglishPrefix(pathname) ? 'en' : DEFAULT_LANGUAGE;
}

function unlocalizedPath(pathname: string) {
  const trimmed = trimTrailingSlash(pathname);
  return hasEnglishPrefix(trimmed) ? trimmed.slice(ENGLISH_PATH_PREFIX.length) : trimmed;
}

export function localizedPath(pathname: string, locale: Language) {
  const path = unlocalizedPath(pathname);
  return locale === 'en' ? `${ENGLISH_PATH_PREFIX}${path}/` : `${path}/`;
}

export function isHomePath(pathname: string) {
  return unlocalizedPath(pathname) === '';
}

export function isAboutPath(pathname: string) {
  return unlocalizedPath(pathname) === '/about';
}
