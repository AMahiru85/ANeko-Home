import { computed, onMounted, ref } from 'vue';
import { ENGLISH_TRANSLATIONS } from '../data/english';
import { DEFAULT_LANGUAGE, languageFromPath, localizedPath, type Language } from './locale';

const routeLanguage = ref<Language>(DEFAULT_LANGUAGE);
let isLanguageInstalled = false;

export function translate(text: string, locale: Language = DEFAULT_LANGUAGE) {
  return locale === 'en' && Object.hasOwn(ENGLISH_TRANSLATIONS, text) ? ENGLISH_TRANSLATIONS[text] : text;
}

export function installLanguage() {
  if (isLanguageInstalled || typeof window === 'undefined') return;
  isLanguageInstalled = true;
  routeLanguage.value = languageFromPath(location.pathname);

  document.addEventListener('astro:after-swap', () => {
    const locale = languageFromPath(location.pathname);
    if (locale === routeLanguage.value) return;
    routeLanguage.value = locale;
    // These elements can survive a swap through transition:persist.
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(element => {
      const text = element.dataset.i18n;
      if (text !== undefined) element.textContent = translate(text, locale);
    });
    document.querySelectorAll<HTMLAnchorElement>('[data-home-about-link]').forEach(link => {
      link.href = localizedPath('/about', locale);
      const label = link.dataset.i18nLabel;
      if (label !== undefined) link.setAttribute('aria-label', translate(label, locale));
    });
  });
}

export function useLanguage(initialLanguage: Language) {
  // Match the static HTML during hydration, then follow client-side swaps.
  const isMounted = ref(false);
  const language = computed(() => isMounted.value ? routeLanguage.value : initialLanguage);
  onMounted(() => {
    installLanguage();
    isMounted.value = true;
  });
  return {
    language,
    t: (text: string) => translate(text, language.value),
  };
}
