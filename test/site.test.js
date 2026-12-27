import assert from 'node:assert/strict';
import test from 'node:test';
import { PROJECT, PROJECTS, projectIndex } from '../src/data/projects.ts';
import { isAboutPath, isHomePath, localeFromPath, localPath } from '../src/lib/locale.ts';
import { horizontalSwipe } from '../src/lib/horizontal-swipe.ts';
import worker from '../worker/index.ts';

test('English is a URL suffix and the home/about routes recognize both locales', () => {
  assert.equal(localPath('/', 'en'), '/en/');
  assert.equal(localPath('/blog/read/', 'en'), '/blog/read/en/');
  assert.equal(localPath('/blog/read/en/', 'zh-CN'), '/blog/read/');
  assert.equal(localPath('/blog/en/', 'en'), '/blog/en/');
  assert.equal(localeFromPath('/gallery/en/'), 'en');
  assert.equal(localeFromPath('/gallery/en/item/'), 'zh-CN');
  assert.ok(isHomePath('/en/'));
  assert.ok(isAboutPath('/about/en/'));
  assert.ok(!isAboutPath('/about/help/'));
});

test('section routing and the carousel share the same ordered catalog', () => {
  assert.deepEqual(PROJECTS.map(project => project.path), ['/blog', '/gallery', '/drive', '/mail']);
  assert.equal(PROJECTS[projectIndex('/blog/read/')], PROJECT.blog);
  assert.equal(projectIndex('/gallery/'), 1);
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
