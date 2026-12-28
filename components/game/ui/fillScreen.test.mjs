import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { canFillScreen, fillScreen, leaveScreen, mayFill, needsHomeScreen } from './fillScreen.ts';

function phone({ fullscreen = true, lock = true, refuse = false } = {}) {
  const calls = [];
  const document = {
    fullscreenElement: null, fullscreenEnabled: fullscreen,
    documentElement: fullscreen ? { requestFullscreen: async () => { calls.push('fullscreen'); if (refuse) throw new TypeError('no'); document.fullscreenElement = {}; } } : {},
    exitFullscreen: async () => { calls.push('exit'); document.fullscreenElement = null; },
  };
  const orientation = lock ? { lock: async way => { calls.push(way); if (!document.fullscreenElement) throw new Error('not fullscreen'); } } : {};
  Object.assign(globalThis, { document, screen: { orientation } });
  return calls;
}
const target = found => ({ closest: () => (found ? {} : null) });

test('fullscreen comes first, since phones only turn the screen of a fullscreen page', async () => {
  const calls = phone();
  await fillScreen();
  assert.deepEqual(calls, ['fullscreen', 'landscape']);
  await fillScreen();
  assert.deepEqual(calls, ['fullscreen', 'landscape', 'landscape'], 'already fullscreen');
});

test('a phone that cannot or may not is left alone', async () => {
  let calls = phone({ fullscreen: false, lock: false });
  assert.equal(canFillScreen(), false);
  await fillScreen();
  assert.deepEqual(calls, []);
  phone({ lock: false });
  await fillScreen();
  calls = phone({ refuse: true });
  await fillScreen();
  assert.deepEqual(calls, ['fullscreen']);
});

test('leaving the game gives the screen back', async () => {
  const calls = phone();
  await leaveScreen();
  assert.deepEqual(calls, []);
  await fillScreen();
  await leaveScreen();
  assert.equal(calls.at(-1), 'exit');
});

test('typing and links are not interrupted', () => {
  assert.equal(mayFill(target(true)), false);
  assert.equal(mayFill(target(false)), true);
  assert.equal(mayFill(null), true);
});

test('only an iPhone in a browser is told about the home screen', () => {
  const ask = ({ agent = 'iPhone', fullscreen = false, app = false }) => {
    phone({ fullscreen });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: `Mozilla/5.0 (${agent})` } });
    globalThis.window = { matchMedia: () => ({ matches: app }) };
    return needsHomeScreen();
  };
  assert.equal(ask({}), true);
  assert.equal(ask({ app: true }), false, 'opened from the home screen');
  assert.equal(ask({ fullscreen: true }), false, 'an iPhone that can fill the screen after all');
  assert.equal(ask({ agent: 'Windows NT 10.0' }), false);
});

test('the home screen app opens the game, and its icons exist', async () => {
  const file = name => new URL(`../../../public${name}`, import.meta.url);
  const app = JSON.parse(await fs.readFile(file('/genting-drift.webmanifest'), 'utf8'));
  assert.deepEqual([app.start_url, app.scope, app.display, app.orientation], ['/game', '/game', 'standalone', 'landscape']);
  const { default: sharp } = await import('sharp');
  for (const { src, sizes } of [...app.icons, { src: '/img/game/icon-180.png', sizes: '180x180' }]) {
    const { width, height, hasAlpha } = await sharp(await fs.readFile(file(src))).metadata();
    assert.equal(`${width}x${height}`, sizes);
    assert.equal(hasAlpha, false, 'iPhones draw black behind see-through icons');
  }
  assert.ok(app.icons.some(({ purpose }) => purpose === 'maskable'));
  const page = await fs.readFile(new URL('../../../app/game/page.tsx', import.meta.url), 'utf8');
  for (const part of ['/genting-drift.webmanifest', '/img/game/icon-180.png', 'apple-mobile-web-app-capable', 'viewportFit: "cover"']) assert.ok(page.includes(part), part);
  // Without it the controls would lose their edges.
  assert.match(await fs.readFile(new URL('../GentingDriftGame.tsx', import.meta.url), 'utf8'), /"--safe": "env\(safe-area-inset-top/);
});

test('the game has one name wherever a player reads it', async () => {
  const read = name => fs.readFile(new URL(`../../../${name}`, import.meta.url), 'utf8');
  const app = JSON.parse(await read('public/genting-drift.webmanifest'));
  assert.deepEqual([app.name, app.short_name], ['Puncak Racing', 'Puncak'], 'a phone cuts a longer name under its icon');
  for (const name of ['app/game/page.tsx', 'components/game/GentingDriftGame.tsx', 'components/game/ui/PhoneScreen.tsx', 'data/projects-data.ts', 'data/project-journals.ts'])
    assert.match(await read(name), /Puncak Racing/, name);
  assert.match(await read('components/game/ui/StartScreen.tsx'), /<Logo /);
  const logo = await read('components/game/ui/Logo.tsx');
  for (const part of [/>Puncak Racing</, /word="PUNCAK"/, /word="RACING"/]) assert.match(logo, part);
  for (const name of ['app/game/page.tsx', 'public/genting-drift.webmanifest', 'components/game/GentingDriftGame.tsx', 'components/game/ui/PhoneScreen.tsx', 'components/game/ui/GameHUD.tsx', 'components/game/README.md', 'data/projects-data.ts', 'data/project-journals.ts'])
    assert.doesNotMatch(await read(name), /Genting Drift\b/, name);
});
