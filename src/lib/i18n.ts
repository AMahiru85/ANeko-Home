import { computed, onMounted, ref, toValue, type MaybeRefOrGetter } from 'vue';
import { ENGLISH } from '../data/english.ts';
import { DEFAULT_LOCALE, pathLocale, localPath, type Locale } from '../navigation/paths.ts';

const currentLocale = ref<Locale>(DEFAULT_LOCALE);
let installed = false;

type Messages = Readonly<Record<string, string>>;

function translate(text: string, locale: Locale, messages?: Messages) {
  if (locale !== 'en') return text;
  if (messages && Object.hasOwn(messages, text)) return messages[text];
  return Object.hasOwn(ENGLISH, text) ? ENGLISH[text] : text;
}

export function translator(locale: MaybeRefOrGetter<Locale>, messages?: Messages) {
  return (text: string) => translate(text, toValue(locale), messages);
}

export function pageText(path: string, overrides?: Messages) {
  const locale = pathLocale(path);
  return { locale, t: translator(locale, overrides) };
}

export function installI18n() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  currentLocale.value = pathLocale(location.pathname);

  document.addEventListener('astro:after-swap', () => {
    const locale = pathLocale(location.pathname);
    if (locale === currentLocale.value) return;
    currentLocale.value = locale;
    // Persisted Astro markup keeps its DOM across language swaps.
    for (const el of document.querySelectorAll<HTMLElement>('[data-i18n], [data-i18n-label], [data-i18n-path]')) {
      const { i18n: text, i18nLabel: label, i18nPath: path } = el.dataset;
      if (text !== undefined) el.textContent = translate(text, locale);
      if (label !== undefined) el.setAttribute('aria-label', translate(label, locale));
      if (path !== undefined) el.setAttribute('href', localPath(path, locale));
    }
  });
}

export function useLocale(initial: Locale) {
  // Match the static HTML during hydration, then follow client-side swaps.
  const hydrated = ref(false);
  const locale = computed(() => hydrated.value ? currentLocale.value : initial);
  onMounted(() => {
    installI18n();
    hydrated.value = true;
  });
  return { locale, t: translator(locale) };
}
