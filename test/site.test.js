import assert from 'node:assert/strict';
import test from 'node:test';
import { PROJECT, PROJECTS, projectIndex } from '../src/data/projects.ts';
import { isAboutPath, isHomePath, pathLocale, localPath, transitionFor } from '../src/navigation/paths.ts';
import { horizontalSwipe } from '../src/lib/horizontal-swipe.ts';
import { messageParts, pageText } from '../src/lib/i18n.ts';
import { ENGLISH, WRITING_ENGLISH } from '../src/data/english.ts';
import { springCurve, springMoving, springSpeed } from '../src/lib/spring.ts';
import worker from '../worker/index.ts';

test('English is a URL suffix and the home/about routes recognize both locales', () => {
  assert.equal(localPath('/', 'en'), '/en/');
  assert.equal(localPath('/blog/read/', 'en'), '/blog/read/en/');
  assert.equal(localPath('/blog/read/en/', 'zh-CN'), '/blog/read/');
  assert.equal(localPath('/blog/en/', 'en'), '/blog/en/');
  assert.equal(pathLocale('/gallery/en/'), 'en');
  assert.equal(pathLocale('/gallery/en/item/'), 'zh-CN');
  assert.ok(isHomePath('/en/'));
  assert.ok(isAboutPath('/about/en/'));
  assert.ok(!isAboutPath('/about/help/'));
});

test('section routing and the carousel share the same ordered catalog', () => {
  assert.deepEqual(PROJECTS.map(project => project.path), ['/drive', '/blog', '/gallery', '/mail']);
  assert.equal(PROJECTS[projectIndex('/blog/read/')], PROJECT.blog);
  assert.equal(projectIndex('/gallery/'), 2);
  assert.equal(projectIndex('/blogroll/'), -1);
  assert.equal(projectIndex(), -1);
});

test('shared horizontal swipes ignore taps, vertical gestures and multi-touch', () => {
  const steps = [];
  const swipe = horizontalSwipe(45, step => steps.push(step));
  const touch = (x, y) => ({ clientX: x, clientY: y });
  const start = (...touches) => swipe.touchstart({ touches });
  const end = (x, y) => swipe.touchend({ touches: [], changedTouches: [touch(x, y)] });
  start(touch(100, 100)); end(101, 100);
  start(touch(100, 100)); end(20, 10);
  start(touch(100, 100), touch(0, 0)); end(20, 100);
  start(touch(100, 100)); swipe.touchcancel(); end(20, 100);
  start(touch(100, 100)); end(20, 100);
  start(touch(100, 100)); end(180, 100);
  assert.deepEqual(steps, [1, -1]);
});

test('the frontend Worker redirects bare /admin and otherwise delegates to assets', async () => {
  const calls = [];
  const env = { ASSETS: { fetch: request => { calls.push(request); return Promise.resolve(new Response('asset')); } } };
  const redirect = await worker.fetch(new Request('https://example.test/admin?next=mail'), env);
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('Location'), 'https://example.test/admin/?next=mail');
  const page = new Request('https://example.test/about/en/');
  assert.equal(await (await worker.fetch(page, env)).text(), 'asset');
  assert.deepEqual(calls, [page]);
});

test('page text uses the same dictionary and keeps the blog layout override local', () => {
  const { locale, t } = pageText('/about/en/');
  assert.equal(locale, 'en');
  assert.equal(t('关于主页'), 'About the site');
  assert.equal(t('博客'), 'Blog');
  assert.equal(pageText('/blog/en/', WRITING_ENGLISH).t('博客'), 'Writing');
  assert.equal(pageText('/blog/', WRITING_ENGLISH).t('博客'), '博客');
  assert.equal(t('constructor'), 'constructor');
});

test('English copy keeps corner quotes, ellipses and message placeholders', () => {
  const marks = text => text.match(/[「」『』…]/gu) ?? [];
  const fields = text => (text.match(/\{[a-z]\w*\}/gi) ?? []).sort();
  for (const [source, translation] of Object.entries(ENGLISH)) {
    for (const text of typeof translation === 'string' ? [translation] : Object.values(translation)) {
      assert.deepEqual(marks(text), marks(source), source);
      assert.deepEqual(fields(text), fields(source), source);
    }
  }
  assert.equal(pageText('/about/en/').t('博客改名为「ANeko Home」。'), 'Renamed the blog to 「ANeko Home」.');
});

test('localized messages interpolate counts and names in either language', () => {
  const { t: en } = pageText('/drive/en/');
  const { t: zh } = pageText('/drive/');
  const items = '{count} 个项目';
  assert.equal(en(items, { count: 0 }), '0 items');
  assert.equal(en(items, { count: 1 }), '1 item');
  assert.equal(en(items, { count: 2 }), '2 items');
  assert.equal(zh(items, { count: 1 }), '1 个项目');
  assert.equal(en('次贡献', { count: 1 }), 'contribution');
  const reply = '回复 {sender}…';
  assert.equal(en(reply, { sender: 'ANeko' }), 'Reply to ANeko…');
  assert.equal(zh(reply, { sender: 'ANeko' }), '回复 ANeko…');
});

test('translated rich text can reorder links and keep the original link data', () => {
  const { t } = pageText('/about/en/');
  const source = 'Neko是猫，「ANeko」自然是一只猫了，灵感来自在 {forum} 认识的一位大佬 {neko}';
  const forum = { text: 'ODDBA', href: 'https://sns.oddba.cn/' };
  const neko = { text: '「neko17」', href: 'https://space.bilibili.com/366704012' };
  const values = { forum, neko };
  const links = parts => parts.filter(part => typeof part !== 'string');
  assert.deepEqual(links(messageParts(source, values)), [forum, neko]);
  assert.deepEqual(links(messageParts(t(source), values)), [neko, forum]);
});

test('route transitions distinguish language, author routes and writing depth', () => {
  assert.equal(transitionFor('/en/', '/about/en/'), 'home-about');
  assert.equal(transitionFor('/about/', '/'), 'about-home');
  assert.equal(transitionFor('/about/en/', '/about/'), 'language');
  assert.equal(transitionFor('/en/', '/drive/en/'), 'section-open');
  assert.equal(transitionFor('/drive/en/', '/en/'), 'section-close');
  assert.equal(transitionFor('/blog/en/', '/blog/read/en/'), 'section-next');
  assert.equal(transitionFor('/blog/read/en/', '/blog/en/'), 'section-prev');
  assert.equal(transitionFor('/blog/', '/gallery/'), undefined);
});

test('motion uses the same spring settling thresholds in both directions', () => {
  assert.equal(springMoving(-.5, -2, false), false);
  assert.equal(springMoving(.51, 0, false), true);
  assert.equal(springMoving(0, 2.1, false), true);
  assert.equal(springMoving(.005, .01, true), false);
  assert.equal(springMoving(-.006, 0, true), true);
  assert.equal(springMoving(0, -.02, true), true);
});

test('spring curves preserve all three damping cases and the initial velocity', () => {
  for (const [config, expected] of [
    [{ stiffness: 150, damping: 12, mass: .1 }, -.030741695946649234],
    [{ stiffness: 140, damping: 26, mass: .14 }, 2.1591843367659145],
    [{ stiffness: 100, damping: 20 }, 3.29746395286877],
  ]) {
    const sample = springCurve(5, -2, 4, config);
    assert.equal(sample(0), 5);
    assert.equal(springSpeed(sample, 0, 5, 4), 4);
    assert.ok(Math.abs(sample(.1) - expected) < 1e-12);
    assert.equal(springSpeed(sample, .003, sample(.003)), (sample(.003) - 5) / .003);
    assert.ok(Math.abs(sample(10) + 2) < 1e-12);
  }
});
