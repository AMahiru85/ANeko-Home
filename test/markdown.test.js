import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarkdown, safeUrl } from '../src/features/blog/markdown.ts';
import { repository } from '../src/features/blog/github-repo.ts';

function elements(source, tag) {
  const result = [];
  function visit(node) {
    if (node.tagName === tag) result.push(node);
    node.children?.forEach(visit);
  }
  parseMarkdown(source).nodes.forEach(visit);
  return result;
}

test('GFM tables, task lists, footnotes and stable heading anchors', () => {
  const source = '## 中文标题\n\n### 中文标题\n\n| X | Y |\n| --- | --- |\n| 1 | 2 |\n\n- [x] ~~完成~~[^a]\n\n[^a]: 说明';
  assert.deepEqual(parseMarkdown(source).headings.map(h => h.id), ['heading-中文标题', 'heading-中文标题-1']);
  assert.equal(elements(source, 'table').length, 1);
  assert.equal(elements(source, 'input')[0].properties.checked, true);
  assert.equal(elements(source, 'del').length, 1);
  assert.equal(elements(source, 'section')[0].properties.dataFootnotes, true);
});

test('repository directives are scoped to Markdown blocks, not code, and reject non-repository paths', () => {
  const card = '::github{repo="saicaca/fuwari"}';
  const source = [
    card, '`' + card + '`', '::github{repo="example/.."}', '::github{repo="example/project/issues"}',
    '::github{repo="https://github.com/user/repo"}', '::custom{tag="extra"}',
    '```md title="example.md"\n' + card + '\n\n\n  more\n```',
  ].join('\n\n');
  assert.deepEqual(elements(source, 'github-card').map(n => n.properties.repo), ['saicaca/fuwari']);
  assert.deepEqual(elements(source, 'code-block')[0].properties, { code: card + '\n\n\n  more', lang: 'md', title: 'example.md' });
  assert.ok(parseMarkdown(source).nodes.some(node => node.value === '::custom{tag="extra"}'));
});

test('custom and GitHub-style callouts preserve nested Markdown and ordinary quotes', () => {
  const source = ':::tip[标题]\n**内容** :spoiler[答案]\n:::\n\n> [!WARNING]\n> 小心\n\n> 普通引用';
  const notes = elements(source, 'notice');
  assert.deepEqual(notes.map(node => node.properties.kind), ['tip', 'warning']);
  assert.equal(notes[0].properties.title, '标题');
  assert.equal(elements(source, 'strong').length, 1);
  assert.equal(elements(source, 'spoiler')[0].properties.value, '答案');
  assert.equal(elements(source, 'blockquote').length, 1);
});

test('raw HTML is literal text and links and images are limited to safe URL schemes', () => {
  const raw = '<em>literal</em>';
  assert.equal(elements(raw, 'em').length, 0);
  assert.equal(safeUrl('/api/files/picture?preview=1', true), true);
  assert.equal(safeUrl('#heading-title'), true);
  assert.equal(safeUrl('mailto:example@example.org'), true);
  assert.equal(safeUrl('mailto:example@example.org', true), false);
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'file:///tmp/example', '']) {
    assert.equal(safeUrl(url), false);
  }
});

test('duplicate repository cards share public metadata; a failed response is not cached', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    description: 'Example', language: 'TypeScript', stargazers_count: 24, forks_count: 3,
  }));
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 403 }));
  await assert.rejects(repository('test/repo'));
  const [first, second] = await Promise.all([repository('test/repo'), repository('Test/Repo')]);
  assert.equal(first.stars, 24);
  assert.equal(second.forks, 3);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://api.github.com/repos/test/repo');
  assert.equal(fetch.mock.calls[0].arguments[1].credentials, 'omit');
});
