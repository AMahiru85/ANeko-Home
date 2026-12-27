import GithubSlugger from 'github-slugger';
import type { Element, ElementContent, Properties, Text } from 'hast';
import type { Blockquote, Code, Heading, Html } from 'mdast';
import { directiveFromMarkdown, type ContainerDirective, type Directives, type LeafDirective, type TextDirective } from 'mdast-util-directive';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { toHast } from 'mdast-util-to-hast';
import { toString } from 'mdast-util-to-string';
import { directive } from 'micromark-extension-directive';
import { gfm } from 'micromark-extension-gfm';

export const notices = { note: '备注', tip: '提示', important: '重要', warning: '警告', caution: '注意' };
type ContentsEntry = { id: string; label: string; depth: number };

function element(tagName: string, properties: Properties, children: ElementContent[] = []): Element {
  return { type: 'element', tagName, properties, children };
}

function text(value: string): Text {
  return { type: 'text', value };
}

// This applies to reference-style links and GFM autolinks as well as inline links.
export function safeUrl(value: unknown, image = false): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const { protocol } = new URL(value, 'https://example.org/');
    return protocol === 'https:' || protocol === 'http:' || (!image && protocol === 'mailto:');
  } catch {
    return false;
  }
}

export function parseMarkdown(source: string, t: (label: string) => string = label => label) {
  const document = fromMarkdown(source, {
    extensions: [gfm(), directive()],
    mdastExtensions: [gfmFromMarkdown(), directiveFromMarkdown()],
  });
  const headings: ContentsEntry[] = [];
  const slugs = new GithubSlugger();
  const literal = (node: Directives) => text(source.slice(node.position?.start.offset, node.position?.end.offset));

  // Construct known elements only. Never forward directive names, arbitrary attributes or raw HTML to Vue.
  const tree = toHast(document, {
    footnoteLabel: t('脚注'),
    footnoteBackLabel: (i) => t('返回引用') + ' ' + (i + 1),
    handlers: {
      html: (_, node: Html) => text(node.value),
      heading(state, node: Heading) {
        const label = toString(node);
        const id = 'heading-' + slugs.slug(label || 'section');
        if (label && node.depth <= 3) headings.push({ id, label, depth: node.depth });
        return element('h' + Math.max(2, node.depth), { id }, state.all(node));
      },
      code(_, node: Code) {
        const title = node.meta?.match(/(?:^|\s)title=(?:"([^"]+)"|'([^']+)')/);
        return element('code-block', { code: node.value, lang: node.lang || '', title: title?.[1] || title?.[2] || '' });
      },
      leafDirective(_, node: LeafDirective) {
        const repo = node.attributes?.repo;
        if (node.name !== 'github' || !repo || !/^[a-z\d][a-z\d-]{0,38}\/(?!\.{1,2}$)[\w.-]{1,100}$/i.test(repo)) {
          return literal(node);
        }
        return element('github-card', { repo });
      },
      textDirective(_, node: TextDirective) {
        return node.name === 'spoiler' ? element('spoiler', { value: toString(node) }) : literal(node);
      },
      containerDirective(state, node: ContainerDirective) {
        if (!Object.hasOwn(notices, node.name)) return literal(node);
        const first = node.children[0];
        let title = '';
        if (first?.type === 'paragraph' && first.data?.directiveLabel) {
          title = toString(first);
          node.children.shift();
        }
        return element('notice', { kind: node.name, title }, state.all(node));
      },
      blockquote(state, node: Blockquote) {
        const first = node.children[0];
        const start = first?.type === 'paragraph' && first.children[0];
        if (start && start.type === 'text') {
          const marker = /^\[!(\w+)\][ \t]*(?:\r?\n|$)/.exec(start.value);
          const kind = marker?.[1].toLowerCase();
          if (marker && kind && Object.hasOwn(notices, kind)) {
            start.value = start.value.slice(marker[0].length);
            if (!start.value && first.children.length === 1) node.children.shift();
            return element('notice', { kind }, state.all(node));
          }
        }
        return element('blockquote', {}, state.all(node));
      },
    },
  });
  return { headings, nodes: tree.type === 'root' ? tree.children : [tree] };
}
