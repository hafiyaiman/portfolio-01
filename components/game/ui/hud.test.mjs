import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inputHints } from './inputHints.ts';

const css = readFileSync(new URL('./SimpleGameHUD.module.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const RULES = [];
(function read(text, media) {
  for (const [, head, body] of text.matchAll(/([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
    if (head.trim().startsWith('@media')) read(body, head);
    else RULES.push({ media, selectors: head.split(',').map(s => s.trim()), body });
  }
})(css, '');
/** Declarations of a selector on a touch screen of this size, later rules winning. */
function style(selector, width, height = 800, coarse = true) {
  const found = {};
  for (const { media, selectors, body } of RULES) {
    if (!selectors.includes(selector)) continue;
    const limits = [...media.matchAll(/(max|min)-(width|height): *(\d+)px/g)];
    if (limits.some(([, end, axis, px]) => { const size = axis === 'width' ? width : height; return end === 'max' ? size > px : size < px; })) continue;
    if (/pointer: *coarse/.test(media) && !coarse) continue;
    for (const line of body.split(';')) { const i = line.indexOf(':'); if (i > 0) found[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  return found;
}
const px = value => { assert.match(value ?? '', /^\d+px$/); return parseInt(value, 10); };

test('all touch buttons fit from 280 px on, at least 8 px from the edges and 44 px large', () => {
  for (let width = 280; width <= 900; width += 2) for (const height of [360, 640]) {
    const row = style('.touchControls', width, height), group = style('.touchControls > div', width, height), button = style('.touchButton', width, height);
    const size = px(button.width);
    assert.ok(size >= 44 && px(button.height) >= 44, `${width}`);
    assert.ok(px(row.left) >= 8 && px(row.right) >= 8 && px(row.bottom) >= 8, `${width}`);
    const used = px(row.left) + px(row.right) + 5 * size + 3 * px(group.gap) + px(row.gap);
    assert.ok(used <= width, `${used} px on a screen of ${width} px`);
    const pause = style('.pause', width, height);
    assert.ok(px(pause.width) >= 44 && px(pause.height) >= 44 && px(pause.right) >= 8);
  }
});

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luminance = rgb => rgb.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
/** Contrast of white on a translucent #rrggbbaa backing over a white scene. */
function overWhite(backing) {
  assert.match(backing ?? '', /^#[0-9a-f]{8}$/i, 'has a translucent backing');
  const alpha = parseInt(backing.slice(7), 16) / 255;
  return 1.05 / (luminance(channels(backing).map(v => v * alpha + 255 * (1 - alpha))) + 0.05);
}

test('the kilometre line and the pause button stay readable over a white scene', () => {
  for (const width of [280, 1280]) {
    assert.ok(overWhite(style('.routeMessage p', width).background) >= 4.5);
    for (const selector of ['.routeMessage p span', '.routeMessage p .area', '.routeMessage p']) assert.equal(Number(style(selector, width).opacity ?? 1), 1, selector);
    for (const selector of ['.pause', '.pause:hover']) assert.ok(overWhite(style(selector, width).background) >= 3, selector);
    assert.ok(overWhite(style('.enableSound', width).background) >= 4.5);
  }
});

test('touch players see no keys or clicks in the pause menu', () => {
  const { device, keys, status, help, audio } = inputHints(false, true);
  assert.equal(device, 'TOUCH');
  assert.equal(keys, null);
  assert.doesNotMatch([device, status, help, audio].join(' '), /keyboard|wasd|arrows|esc\b|enter|click/i);
});

test('a keyboard or a connected controller keeps its own hints, on a touch screen too', () => {
  assert.equal(inputHints(false, false).device, 'KEYBOARD');
  assert.deepEqual(inputHints(false, false).keys, { select: '↑ ↓', confirm: 'ENTER', sections: 'Q / E', back: 'ESC' });
  for (const touch of [false, true]) {
    assert.equal(inputHints(true, touch).device, 'CONTROLLER');
    assert.equal(inputHints(true, touch).keys?.sections, 'LB / RB');
  }
});
