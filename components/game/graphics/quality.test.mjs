import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DEFAULT_SETTINGS, LEVELS, PRESETS, parseSettings, resolveQuality, withQuality } from './quality.ts';

test('bad saved data falls back to Auto', () => {
  for (const raw of [null, '', '{', '[]', 'null', '{"preset":"extreme"}', '{"preset":"constructor"}', '{"preset":"custom","custom":{"viewDistance":9}}'])
    assert.deepEqual(parseSettings(raw), DEFAULT_SETTINGS);
});
test('one invalid or missing field rejects otherwise valid settings', () => {
  const valid = { ...DEFAULT_SETTINGS, preset: 'high' };
  const bad = [
    { frameLimit: 75 }, { frameLimit: '60' }, { adaptiveResolution: 1 }, { showFps: undefined }, { custom: null },
    ...[45, 115, 62, '90', null].map(resolutionScale => ({ custom: { ...PRESETS.high, resolutionScale } })),
    ...[{ viewDistance: 9 }, { vegetation: 'off' }, { shadows: 'low' }, { reflections: 'ultra' }, { effects: 'potato' }]
      .map(change => ({ custom: { ...PRESETS.high, ...change } })),
  ];
  for (const change of bad)
    assert.deepEqual(parseSettings(JSON.stringify({ ...valid, ...change })), DEFAULT_SETTINGS, JSON.stringify(change));
});
test('valid settings survive a round trip', () => {
  const s = { ...DEFAULT_SETTINGS, preset: 'high', frameLimit: 120, showFps: true };
  assert.deepEqual(parseSettings(JSON.stringify(s)), s);
  const custom = { ...s, preset: 'custom', frameLimit: 'unlimited', custom: { ...PRESETS.ultra, resolutionScale: 110 } };
  assert.deepEqual(parseSettings(JSON.stringify(custom)), custom);
});
test('unknown saved fields are dropped', () => {
  const s = { ...DEFAULT_SETTINGS, preset: 'low' };
  assert.deepEqual(parseSettings(JSON.stringify({ ...s, traffic: 'high', custom: { ...s.custom, blur: true } })), s);
});
test('changing one quality value starts from what is on screen and becomes Custom', () => {
  const s = withQuality({ ...DEFAULT_SETTINGS, preset: 'auto' }, 'high', { shadows: 'off' });
  assert.equal(s.preset, 'custom');
  assert.deepEqual(s.custom, { ...PRESETS.high, shadows: 'off' });
  assert.equal(PRESETS.high.shadows, 'high');
});
test('auto follows its level; a chosen preset ignores it', () => {
  assert.equal(resolveQuality(DEFAULT_SETTINGS, 'low'), PRESETS.low);
  assert.equal(resolveQuality({ ...DEFAULT_SETTINGS, preset: 'ultra' }, 'low'), PRESETS.ultra);
});
test('presets run from potato to ultra with the planned values', () => {
  assert.deepEqual(LEVELS, ['potato', 'low', 'medium', 'high', 'ultra']);
  const column = key => LEVELS.map(level => PRESETS[level][key]);
  assert.deepEqual(column('resolutionScale'), [60, 75, 90, 100, 100]);
  assert.deepEqual(column('viewDistance'), [250, 400, 650, 1100, 1800]);
  assert.deepEqual(column('vegetation'), [...LEVELS]);
  assert.deepEqual(column('shadows'), ['off', 'basic', 'medium', 'high', 'ultra']);
  assert.deepEqual(column('reflections'), ['static', 'static', 'basic', 'medium', 'high']);
  assert.deepEqual(column('effects'), ['low', 'low', 'medium', 'high', 'high']);
});

const KEY = 'genting_drift_graphics';
let storeCopies = 0;
async function openStore(t, storage) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...storage });
  // The store uses the app's extensionless imports, which Node does not resolve.
  const hooks = registerHooks({
    resolve: (id, context, next) => next(id === './quality' ? './quality.ts' : id, context),
  });
  t.after(() => {
    hooks.deregister();
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  return import(`./useGraphicsStore.ts?copy=${storeCopies++}`);
}
function memory(saved = {}) {
  const items = new Map(Object.entries(saved));
  return { items, value: { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) } };
}

test('the store saves each settings change and loads it again, but not live values', async t => {
  const storage = memory();
  const { useGraphicsStore: store, loadGraphicsSettings } = await openStore(t, { value: storage.value });
  store.getState().setAutoLevel('ultra');
  store.getState().setRenderScale(70);
  assert.equal(storage.items.size, 0);
  store.getState().setPreset('high');
  store.getState().setOption({ frameLimit: 60 });
  store.getState().setQuality({ shadows: 'off' });
  const { settings } = store.getState();
  assert.deepEqual(settings, { ...DEFAULT_SETTINGS, preset: 'custom', frameLimit: 60, custom: { ...PRESETS.high, shadows: 'off' } });
  assert.deepEqual(JSON.parse(storage.items.get(KEY)), settings);
  store.setState({ settings: DEFAULT_SETTINGS });
  loadGraphicsSettings();
  assert.deepEqual(store.getState().settings, settings);
});
test('blocked storage keeps the game on Auto and still allows changes', async t => {
  const { useGraphicsStore: store, loadGraphicsSettings } = await openStore(t, { get() { throw new Error('blocked'); } });
  loadGraphicsSettings();
  assert.deepEqual(store.getState().settings, DEFAULT_SETTINGS);
  store.getState().setPreset('low');
  assert.equal(store.getState().settings.preset, 'low');
});
test('a chosen level waits for its shaders while the picture is held, and the settings do not', async t => {
  const { useGraphicsStore: store, holdPicture, isPreparing } = await openStore(t, { value: memory().value });
  const shown = () => store.getState().shown;
  store.getState().setPreset('low');
  assert.deepEqual(shown(), { quality: PRESETS.low, auto: false }, 'nothing holds it');
  holdPicture(true);
  store.getState().setPreset('ultra');
  assert.equal(store.getState().settings.preset, 'ultra');
  assert.equal(store.getState().renderScale, 100);
  assert.equal(shown().quality, PRESETS.low);
  assert.ok(isPreparing(store.getState()));
  store.getState().setPreset('low');
  assert.ok(!isPreparing(store.getState()), 'back at what is drawn');
  store.getState().setPreset('high');
  store.getState().showChosen();
  assert.equal(shown().quality, PRESETS.high);
  store.getState().setQuality({ resolutionScale: 80 });
  assert.ok(!isPreparing(store.getState()), 'the resolution needs no shaders');
  store.getState().setQuality({ shadows: 'off' });
  assert.ok(isPreparing(store.getState()));
  holdPicture(false);
  assert.equal(shown().quality.shadows, 'off', 'whoever lets go shows it');
});
test('Auto and the same level by hand are two looks, and a level of Auto is shown at once', async t => {
  const { useGraphicsStore: store, holdPicture, isPreparing } = await openStore(t, { value: memory().value });
  holdPicture(true);
  store.getState().setPreset('medium');
  assert.ok(isPreparing(store.getState()));
  store.getState().setPreset('auto');
  store.getState().setAutoLevel('high');
  assert.deepEqual(store.getState().shown, { quality: PRESETS.high, auto: true });
});
test('live scale restarts when its maximum changes, and is kept otherwise', async t => {
  const storage = memory({ [KEY]: JSON.stringify({ ...DEFAULT_SETTINGS, preset: 'potato' }) });
  const { useGraphicsStore: store, loadGraphicsSettings } = await openStore(t, { value: storage.value });
  const scale = () => store.getState().renderScale;
  assert.equal(scale(), 90);
  loadGraphicsSettings();
  assert.equal(scale(), 60);
  store.getState().setPreset('auto');
  store.getState().setAutoLevel('high');
  assert.equal(scale(), 100);
  store.getState().setRenderScale(70);
  store.getState().setQuality({ shadows: 'off' });
  store.getState().setOption({ showFps: true });
  assert.equal(scale(), 70);
  store.getState().setOption({ adaptiveResolution: false });
  assert.equal(scale(), 100);
});
