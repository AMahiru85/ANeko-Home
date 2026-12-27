import { common, createLowlight } from 'lowlight';

const highlighter = createLowlight(common);

export function highlight(code: string, lang: string) {
  const language = lang.toLowerCase();
  if (highlighter.registered(language)) return highlighter.highlight(language, code).children;
}
