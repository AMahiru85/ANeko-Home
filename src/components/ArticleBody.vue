<script setup lang="ts">
import { ChevronDown, CircleAlert, Info, Lightbulb, MessageSquareWarning, TriangleAlert } from '@lucide/vue';
import type { RootContent } from 'hast';
import { computed, defineComponent, h, onMounted, ref, type VNodeChild } from 'vue';
import { translate } from '../lib/language';
import type { Language } from '../lib/locale';
import { notices, parseMarkdown, safeUrl } from '../lib/markdown';
import CodeBlock from './CodeBlock.vue';
import GitHubCard from './GitHubCard.vue';
import PictureViewer from './PictureViewer.vue';
import '../styles/markdown.css';

const { source, language, preview = false } = defineProps<{ source: string; language: Language; preview?: boolean }>();
const t = (label: string) => translate(label, language);
const icons = { note: Info, tip: Lightbulb, important: MessageSquareWarning, warning: TriangleAlert, caution: CircleAlert };
const viewer = ref<InstanceType<typeof PictureViewer>>();
const article = ref<HTMLElement>();

const Spoiler = defineComponent({
  props: { value: String },
  setup(props) {
    const shown = ref(false);
    return () => h('button', {
      type: 'button', class: 'spoiler', 'aria-expanded': shown.value,
      'aria-label': shown.value ? undefined : t('显示隐藏内容'),
      title: t(shown.value ? '隐藏内容' : '显示隐藏内容'),
      onClick: () => { shown.value = !shown.value; },
    }, props.value);
  },
});

const content = computed(() => {
  const { headings, nodes } = parseMarkdown(source, t);
  const pictures: { src: string; title: string }[] = [];

  function render(node: RootContent, linked = false): VNodeChild {
    if (node.type === 'text') return node.value;
    if (node.type !== 'element') return null;
    const { tagName: tag, properties: p } = node;
    const children = node.children.map(child => render(child, linked || tag === 'a'));
    if (tag === 'github-card') return h(GitHubCard, { repo: String(p.repo) });
    if (tag === 'code-block') return h(CodeBlock, { code: String(p.code), lang: String(p.lang), title: String(p.title), language });
    if (tag === 'spoiler') return h(Spoiler, { value: String(p.value) });
    if (tag === 'notice') {
      const kind = p.kind as keyof typeof notices;
      return h('div', { class: ['notice', kind] }, [
        h('div', { class: 'notice-title' }, [h(icons[kind], { size: 17, 'aria-hidden': true }), p.title || t(notices[kind])]),
        ...children,
      ]);
    }
    if (tag === 'img') {
      const alt = String(p.alt || '');
      if (!safeUrl(p.src, true)) return alt;
      const image = h('img', { src: p.src, alt, title: p.title, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
      if (linked) return image;
      const index = pictures.push({ src: p.src, title: alt }) - 1;
      return h('button', {
        type: 'button', class: 'article-picture', 'aria-label': alt || t('打开图片'),
        onClick: () => viewer.value?.open(index),
      }, [image]);
    }
    if (tag === 'a') {
      if (!safeUrl(p.href)) return children;
      const newTab = !p.href.startsWith('#') && (preview || /^https?:|^\/\//i.test(p.href));
      return h('a', {
        href: p.href, title: p.title, id: p.id, class: p.className,
        'aria-label': p.ariaLabel, 'aria-describedby': p.ariaDescribedBy,
        target: newTab ? '_blank' : undefined, rel: newTab ? 'noopener noreferrer' : undefined,
      }, children);
    }
    if (tag === 'table') return h('div', { class: 'article-table', tabindex: 0 }, [h('table', children)]);
    const { className, ...attrs } = p;
    return h(tag, { ...attrs, class: className }, children);
  }
  return { headings, blocks: nodes.map(node => render(node)), pictures };
});
const Blocks = () => content.value.blocks;

// Article data arrives after navigation, so the browser may have missed the initial anchor.
onMounted(() => {
  const hash = location.hash.slice(1);
  if (!hash) return;
  let id = hash;
  try { id = decodeURIComponent(hash); } catch { /* Invalid percent encoding: use the literal fragment. */ }
  const target = document.getElementById(id) || document.getElementById(hash);
  if (target && article.value?.contains(target)) target.scrollIntoView();
});
</script>

<template>
  <div ref="article" class="article-body">
    <details v-if="content.headings.length > 1" class="article-contents">
      <summary><ChevronDown :size="16" />{{ t('文章目录') }}</summary>
      <nav :aria-label="t('文章目录')">
        <a v-for="entry in content.headings" :key="entry.id" :href="'#' + entry.id" :class="{ sub: entry.depth === 3 }">{{ entry.label }}</a>
      </nav>
    </details>
    <Blocks />
  </div>
  <PictureViewer v-if="content.pictures.length" ref="viewer" :pictures="content.pictures" :language="language" />
</template>
