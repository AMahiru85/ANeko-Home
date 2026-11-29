export type Language = 'en' | 'zh-CN';
export const DEFAULT_LANGUAGE: Language = 'en';
export const LANGUAGE_PREFERENCE_KEY = 'aneko:language';

function trimTrailingSlash(pathname: string) {
  return pathname.replace(/\/+$/, '');
}

export function languageFromPath(pathname: string): Language {
  return trimTrailingSlash(pathname).endsWith('/zh') ? 'zh-CN' : DEFAULT_LANGUAGE;
}

function unlocalizedPath(pathname: string) {
  const trimmed = trimTrailingSlash(pathname);
  return trimmed.endsWith('/zh') ? trimmed.slice(0, -3) : trimmed;
}

export function localizedPath(pathname: string, locale: Language) {
  const path = unlocalizedPath(pathname);
  return locale === 'zh-CN' ? path + '/zh/' : path + '/';
}

export function isHomePath(pathname: string) {
  return unlocalizedPath(pathname) === '';
}

export function isAboutPath(pathname: string) {
  return unlocalizedPath(pathname) === '/about';
}
