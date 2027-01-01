import test from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map(), store = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) };
Object.assign(globalThis, {
  localStorage: store, sessionStorage: store,
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game', search: '', hostname: 'example.com' }, localStorage: store }),
  document: Object.assign(new EventTarget(), { hidden: false }),
});
const { SETTINGS_PAGES, settingsRows } = await import('./settingsRows.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useAudioStore } = await import('../audio/useAudioStore.ts');
const { useCameraStore } = await import('../camera/useCameraStore.ts');

const { useRaceStore } = await import('../race/useRaceStore.ts');

const said = [];
const build = more => settingsRows({ touch: false, pad: { connected: false, name: '' }, road: true, test: () => said.push('test'), arrange: () => said.push('arrange'), say: text => said.push(text), ...more });
const labels = rows => rows.map(({ label }) => label);

test('every setting has its place, and only one', () => {
  assert.deepEqual([...SETTINGS_PAGES], ['Driving', 'Graphics', 'Sound', 'Controls']);
  const pages = build();
  assert.deepEqual(Object.fromEntries(SETTINGS_PAGES.map(page => [page, labels(pages[page].rows)])), {
    Driving: ['Handling', 'Transmission', 'Camera', 'Cockpit', 'Conditions', 'Time', 'Weather'],
    Graphics: ['Quality', 'Frame limit', 'Show FPS'],
    Sound: ['Sound', 'Volume', 'Radio', 'Radio volume'],
    Controls: ['Keyboard', 'Controller', 'D-pad steering', 'Vibration', 'Adaptive triggers'],
  });
  assert.deepEqual([pages.Graphics.more.label, labels(pages.Graphics.more.rows)], ['Advanced', ['Adaptive resolution', 'Resolution scale', 'View distance', 'Vegetation', 'Shadows', 'Reflections', 'Effects']]);
  assert.deepEqual([pages.Sound.more.label, labels(pages.Sound.more.rows)], ['More', ['Engine volume', 'Tyre volume', 'Rain and thunder', "Friends' sound"]]);
  assert.deepEqual([pages.Driving.more, pages.Controls.more], [undefined, undefined]);
});

test('a phone without a controller is not told about the keyboard', () => {
  assert.deepEqual(labels(build({ touch: true }).Controls.rows).slice(0, 2), ['Touch layout', 'Controller']);
  assert.deepEqual(labels(build({ touch: true, pad: { connected: true, name: 'Pad' } }).Controls.rows).slice(0, 2), ['Touch layout', 'Keyboard']);
});

const row = (page, label, more) => { const { rows, more: rest } = build(more)[page]; return [...rows, ...rest?.rows ?? []].find(entry => entry.label === label); };
test('the rows change the settings, both ways', () => {
  useGameStore.setState({ assistLevel: 'sport' });
  row('Driving', 'Handling').next();
  assert.deepEqual([useGameStore.getState().assistLevel, row('Driving', 'Handling').value, kept.get('genting_drift_assist')], ['pro', 'Pro', 'pro']);
  row('Driving', 'Handling').prev();
  assert.equal(useGameStore.getState().assistLevel, 'sport');
  assert.equal(row('Driving', 'Transmission').value, 'Automatic');
  row('Driving', 'Transmission').next();
  assert.equal(row('Driving', 'Transmission').value, 'Manual');
  assert.equal(JSON.parse(kept.get('genting-transmission-settings')).state.manual, true);
  row('Driving', 'Transmission').prev();
  assert.equal(row('Driving', 'Transmission').value, 'Automatic');
  row('Driving', 'Camera').next();
  assert.deepEqual([useCameraStore.getState().mode, row('Driving', 'Camera').value], ['close', 'Close chase']);
  assert.equal(JSON.parse(kept.get('genting-camera')).state.mode, 'close');
  row('Driving', 'Camera').prev();
  row('Driving', 'Camera').prev();
  assert.deepEqual([useCameraStore.getState().mode, row('Driving', 'Camera').value], ['free', 'Free']);
  row('Sound', 'Volume').prev();
  assert.equal(row('Sound', 'Volume').value, '60%');
  row('Controls', 'Vibration').next();
  assert.equal(row('Controls', 'Vibration').value, 'Off');
  row('Controls', 'Controller').run();
  row('Controls', 'Touch layout', { touch: true }).run();
  assert.deepEqual(said, ['test', 'arrange']);
});

test('sound that the browser holds back is turned on, but only on the road', () => {
  let asked = 0;
  window.addEventListener('genting-enable-audio', () => asked++);
  useAudioStore.setState({ status: 'locked', muted: false });
  assert.equal(row('Sound', 'Sound').value, 'Turn on');
  row('Sound', 'Sound').run();
  assert.equal(asked, 1);
  assert.equal(row('Sound', 'Sound', { road: false }).value, 'On');
  row('Sound', 'Sound', { road: false }).run();
  assert.equal(useAudioStore.getState().muted, true);
});

test('rain and thunder have a volume of their own beside the other sounds', () => {
  row('Sound', 'Rain and thunder').prev();
  assert.equal(useAudioStore.getState().weather, 0.9);
  assert.equal(row('Sound', 'Rain and thunder').value, '90%');
});

test('in Kelam Kabut everybody steers a go-kart, so handling cannot be chosen', () => {
  const before = useRaceStore.getState(), race = kind => useRaceStore.setState({ own: 0, race: { kind, phase: 'racing', road: 'dry', racers: [{ grid: 0, outcome: 'racing' }] } });
  useGameStore.setState({ assistLevel: 'pro' });
  race('pack');
  const { note, unavailable, help, run } = row('Driving', 'Handling');
  assert.deepEqual([note, unavailable, help], ['Go-kart', true, 'In Kelam Kabut every car steers like a go-kart, the same for everybody.']);
  assert.deepEqual([row('Driving', 'Transmission').note, row('Driving', 'Transmission').unavailable], ['Automatic', true]);
  run();
  assert.equal(useGameStore.getState().assistLevel, 'pro');
  race('time');
  assert.equal(row('Driving', 'Handling').value, 'Pro');
  useRaceStore.setState(before, true);
});
