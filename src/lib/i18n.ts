import { computed, onMounted, ref, toValue, type MaybeRefOrGetter } from 'vue';
import { ENGLISH_TRANSLATIONS } from '../data/english';
import { DEFAULT_LOCALE, localeFromPath, localPath, type Locale } from './locale';

const routeLocale = ref<Locale>(DEFAULT_LOCALE);
let installed = false;

type Messages = Readonly<Record<string, string>>;

function translate(text: string, locale: Locale, messages?: Messages) {
  if (locale !== 'en') return text;
  if (messages && Object.hasOwn(messages, text)) return messages[text];
  return Object.hasOwn(ENGLISH_TRANSLATIONS, text) ? ENGLISH_TRANSLATIONS[text] : text;
}

export function translator(locale: MaybeRefOrGetter<Locale>, messages?: Messages) {
  return (text: string) => translate(text, toValue(locale), messages);
}

export function installI18n() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  routeLocale.value = localeFromPath(location.pathname);

  document.addEventListener('astro:after-swap', () => {
    const locale = localeFromPath(location.pathname);
    if (locale === routeLocale.value) return;
    routeLocale.value = locale;
    // These elements can survive a swap through transition:persist.
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(element => {
      const text = element.dataset.i18n;
      if (text !== undefined) element.textContent = translate(text, locale);
    });
    document.querySelectorAll<HTMLAnchorElement>('[data-home-about-link]').forEach(link => {
      link.href = localPath('/about', locale);
      const label = link.dataset.i18nLabel;
      if (label !== undefined) link.setAttribute('aria-label', translate(label, locale));
    });
  });
}

export function useLocale(initialLocale: Locale) {
  // Match the static HTML during hydration, then follow client-side swaps.
  const hydrated = ref(false);
  const locale = computed(() => hydrated.value ? routeLocale.value : initialLocale);
  onMounted(() => {
    installI18n();
    hydrated.value = true;
  });
  return { locale, t: translator(locale) };
}
