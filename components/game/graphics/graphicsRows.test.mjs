import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, PRESETS } from './quality.ts';
import { buildGraphicsRows, timeRow, weatherRow } from '../ui/graphicsRows.ts';

function setup(change = {}, autoLevel = 'medium', weather = 'real', time = 'real') {
  const calls = [];
  const record = name => value => calls.push([name, value]);
  const { rows: main, advanced } = buildGraphicsRows(
    { settings: { ...DEFAULT_SETTINGS, ...change }, autoLevel },
    { setPreset: record('preset'), setQuality: record('quality'), setOption: record('option') },
  );
  const rows = [...main, ...advanced, timeRow(time, record('time')), weatherRow(weather, record('weather'))];
  return { calls, rows, row: label => rows.find(r => r.label === label) };
}
const custom = change => ({ preset: 'custom', custom: { ...PRESETS.medium, ...change } });

test('rows follow the order of the design and are all cyclers with help', () => {
  const { rows } = setup();
  assert.deepEqual(rows.map(r => r.label), [
    'Quality', 'Frame limit', 'Show FPS', 'Adaptive resolution', 'Resolution scale', 'View distance',
    'Vegetation', 'Shadows', 'Reflections', 'Effects', 'Time', 'Weather',
  ]);
  for (const r of rows) assert.ok(r.isCycler && r.value && r.help && r.prev && r.next && r.run, r.label);
});

/** Every value of a row in the order in which it turns, starting with the real one. */
function turns(label, chosen) {
  const seen = [];
  for (let at = 'real'; !seen.some(([, choice]) => choice === at);) {
    const { row, calls } = setup({}, 'medium', ...chosen(at));
    seen.push([row(label).value, at]);
    row(label).next();
    at = calls[0][1];
  }
  return seen.map(([value]) => value);
}

test('Time and Weather turn through everything, and say that they are only for you', () => {
  assert.deepEqual(turns('Time', time => ['real', time]), ['Real time', 'Dawn', 'Morning', 'Noon', 'Afternoon', 'Sunset', 'Night']);
  assert.deepEqual(turns('Weather', weather => [weather]), ['Real Genting', 'Clear', 'Cloudy', 'Kabus', 'Drizzle', 'Rain and sun', 'Rain and kabus', 'Heavy rain', 'Thunderstorm', 'Haze']);
  for (const [weather, time] of [['real', 'real'], ['storm', 'night']]) for (const label of ['Time', 'Weather']) assert.match(setup({}, 'medium', weather, time).row(label).help, /[Oo]nly/);
});

test('while a level is made ready, what changes the picture says so', () => {
  const nothing = () => {}, { rows, advanced } = buildGraphicsRows({ settings: DEFAULT_SETTINGS, autoLevel: 'medium' }, { setPreset: nothing, setQuality: nothing, setOption: nothing }, true);
  assert.deepEqual([...rows, ...advanced].filter(({ help }) => /ready/.test(help)).map(({ label }) => label), ['Quality', 'View distance', 'Vegetation', 'Shadows', 'Reflections', 'Effects']);
  assert.ok(setup().rows.every(({ help }) => !/ready/.test(help)));
});

test('Preset names the level Auto is using, but not for a chosen preset', () => {
  assert.equal(setup().row('Quality').value, 'Auto (medium)');
  assert.equal(setup({ preset: 'high' }).row('Quality').value, 'High');
  assert.equal(setup(custom({})).row('Quality').value, 'Custom');
});

test('Preset walks every option in both directions and never lands on Custom', () => {
  const order = ['auto', 'potato', 'low', 'medium', 'high', 'ultra'];
  order.forEach((preset, i) => {
    const { row, calls } = setup({ preset });
    row('Quality').next();
    row('Quality').prev();
    assert.deepEqual(calls, [['preset', order[(i + 1) % 6]], ['preset', order[(i + 5) % 6]]]);
  });
  const { row, calls } = setup(custom({}));
  row('Quality').next();
  row('Quality').prev();
  assert.deepEqual(calls, [['preset', 'auto'], ['preset', 'ultra']]);
});

test('quality rows change one value, starting from what is on screen', () => {
  const { row, calls } = setup({}, 'low');
  assert.equal(row('Shadows').value, 'Basic');
  row('Shadows').next();
  row('Shadows').prev();
  row('View distance').next();
  row('Vegetation').next();
  row('Reflections').next();
  row('Effects').prev();
  assert.deepEqual(calls, [
    ['quality', { shadows: 'medium' }], ['quality', { shadows: 'off' }], ['quality', { viewDistance: 650 }],
    ['quality', { vegetation: 'medium' }], ['quality', { reflections: 'basic' }], ['quality', { effects: 'high' }],
  ]);
});

test('Resolution scale steps by 5 and stops at both ends', () => {
  const middle = setup();
  assert.equal(middle.row('Resolution scale').value, '90%');
  middle.row('Resolution scale').next();
  middle.row('Resolution scale').prev();
  assert.deepEqual(middle.calls, [['quality', { resolutionScale: 95 }], ['quality', { resolutionScale: 85 }]]);

  // A repeated value would still switch the preset to Custom, so the ends must do nothing.
  const top = setup(custom({ resolutionScale: 110 }));
  top.row('Resolution scale').next();
  top.row('Resolution scale').run();
  assert.deepEqual(top.calls, []);
  const bottom = setup(custom({ resolutionScale: 50 }));
  bottom.row('Resolution scale').prev();
  assert.deepEqual(bottom.calls, []);
});

test('Frame limit and the switches use options, not quality', () => {
  const { row, calls } = setup();
  assert.equal(row('Frame limit').value, 'Match display');
  assert.equal(setup({ frameLimit: 60 }).row('Frame limit').value, '60 FPS');
  assert.equal(row('Adaptive resolution').value, 'On');
  assert.equal(row('Show FPS').value, 'Off');
  row('Frame limit').next();
  row('Frame limit').prev();
  row('Adaptive resolution').run();
  row('Show FPS').prev();
  assert.deepEqual(calls, [
    ['option', { frameLimit: 30 }], ['option', { frameLimit: 'unlimited' }],
    ['option', { adaptiveResolution: false }], ['option', { showFps: true }],
  ]);
});
