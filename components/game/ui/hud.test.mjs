import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inputHints } from './inputHints.ts';
import { PAD_REACH, padUnder } from './padUnder.ts';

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

test('the touch pads are thumb sized, stay apart and leave the car free on every phone held sideways', () => {
  for (let width = 480; width <= 1400; width += 4) for (const height of [280, 320, 360, 390, 430, 768, 1024]) {
    if (width < 600 && height > 350) continue; // No screen has this shape sideways.
    const size = style('.hud', width, height), pads = style('.pads', width, height), [, side, bottom] = pads.padding.split(' ').map(px), gap = px(pads.gap);
    const gas = px(size['--gas']), lever = px(size['--lever']);
    for (const name of ['--low', '--steer-width', '--brake-width', '--gas-width', '--gas']) assert.ok(px(size[name]) >= 64, name);
    assert.ok(lever >= 48 && side >= 8 && bottom >= 8);
    assert.equal(style('.steering', width, height).display, 'flex');
    assert.equal(style('.pedals', width, height).display, 'grid');
    const left = side + 2 * px(size['--steer-width']) + gap, right = side + px(size['--brake-width']) + gap + px(size['--gas-width']);
    assert.ok(left + right + 70 <= width, `${left} + ${right} px on a screen of ${width} px`);
    // The horn stands between the thumbs, a finger's reach away from the steering.
    assert.equal(style('.signals', width, height).display, 'flex');
    const [, times, beside] = style('.signals', width, height).left.match(/^calc\((\d) \* var\(--steer-width\) \+ (\d+)px\)$/).map(Number), horn = times * px(size['--steer-width']) + beside + side;
    assert.ok(px(style('.horn', width, height).width) >= 48 && horn >= left + PAD_REACH);
    assert.ok(horn + px(style('.horn', width, height).width) + PAD_REACH <= width - right, `horn at ${width}`);
    // The high beam stands on it.
    assert.equal(style('.signals', width, height)['flex-direction'], 'column');
    assert.ok(px(style('.highBeam', width, height).width) >= 48);
    // The pack stands above the lights and the horn, a finger's reach away from both and from the steering and the pedals.
    const pack = style('.packSlot', width, height), size_ = px(pack.width), up = px(pack.bottom);
    assert.ok(size_ >= 64 && px(pack.height) === size_);
    assert.equal(pack.left, 'calc(2 * var(--steer-width) + 50px)');
    assert.ok(up >= bottom + 2 * 52 + gap + PAD_REACH, `${up} px up`);
    assert.ok(horn + size_ + PAD_REACH <= width - right, `pack at ${width}`);
    assert.ok(up + size_ + 60 <= height, `below the clock at ${height}`);
    // The handbrake stays below the pause button.
    const pause = style('.pause', width, height);
    assert.ok(bottom + gas + gap + lever + px(pause.top) + px(pause.height) + 8 <= height, `${height}`);
    assert.ok(px(pause.width) >= 44 && px(pause.height) >= 44 && px(pause.right) >= 8);
  }
  assert.equal(style('.pads', 1280, 720, false).display, 'none');
});

test('words without a box have a dark edge, on which they stay readable over a white scene', () => {
  const dark = luminance(channels('#0b1417'));
  assert.equal(style('.pad text', 844, 390).stroke, '#0b1417');
  for (const selector of ['.routeMessage p', '.score', '.toll p']) assert.equal(style(selector, 844, 390)['text-shadow'], 'var(--edge)');
  assert.match(style('.hud', 844, 390)['--edge'], /^0 0 2px #0b1417,/);
  for (const color of ['#ffffff', '#e3e8eb', '#ffcf33', style('.hud', 844, 390)['--limit']]) assert.ok((luminance(channels(color)) + 0.05) / (dark + 0.05) >= 4.5, color);
});

test('a held finger opens no menu and selects no words, but the name can still be edited', () => {
  const menu = readFileSync(new URL('./menu.module.css', import.meta.url), 'utf8');
  assert.match(menu, /\(pointer: coarse\) \{\s*\.theme \{ user-select: none; -webkit-touch-callout: none; \}/);
  assert.match(menu, /\.theme :is\(input, textarea\) \{ user-select: text;/);
});

test('a thumb keeps its pad until it slides onto another one', () => {
  const pads = [{ left: 0, top: 0, right: 90, bottom: 90 }, { left: 98, top: 0, right: 188, bottom: 90 }];
  assert.equal(padUnder(pads, 45, 45), 0);
  assert.equal(padUnder(pads, 45, 100), 0, 'lands just below');
  assert.equal(padUnder(pads, 45, 90 + PAD_REACH + 1), -1, 'lands too far away');
  assert.equal(padUnder(pads, 45, 400, 0), 0, 'drifts off');
  assert.equal(padUnder(pads, 97, 45, 0), 0, 'over the gap');
  assert.equal(padUnder(pads, 100, 45, 0), 1, 'slides across');
});

test('the Look Back button is shown only with the touch controls', () => {
  for (const [width, height] of [[390, 844], [844, 390], [1280, 720]]) {
    assert.equal(style('.lookBack', width, height, true).display, 'grid');
    assert.equal(style('.lookBack', width, height, false).display, 'none');
    assert.equal(style('.camera', width, height, true).display, 'grid');
    assert.equal(style('.camera', width, height, false).display, 'none');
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
    for (const selector of ['.routeMessage p span', '.routeMessage p .area', '.routeMessage p']) assert.equal(Number(style(selector, width).opacity ?? 1), 1, selector);
    for (const selector of ['.pause::before', '.pause:hover::before']) assert.ok(overWhite(style(selector, width).background) >= 3, selector);
    assert.ok(overWhite(style('.enableSound', width).background) >= 4.5);
  }
});

test('touch players see no keys or clicks in the pause menu', () => {
  const { keys, status, help, audio } = inputHints(false, true);
  assert.equal(keys, null);
  assert.doesNotMatch([status, help, audio].join(' '), /keyboard|wasd|arrows|esc\b|enter|click/i);
});

test('a keyboard or a connected controller keeps its own hints, on a touch screen too', () => {
  assert.deepEqual(inputHints(false, false).keys, { select: '↑ ↓', confirm: 'Enter', sections: 'Q / E', back: 'Esc' });
  for (const touch of [false, true]) {
    assert.equal(inputHints(true, touch).status, 'Connected');
    assert.equal(inputHints(true, touch).keys?.sections, 'LB / RB');
  }
});
