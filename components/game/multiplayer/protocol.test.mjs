import test from 'node:test';
import assert from 'node:assert/strict';
import { ROUTE_LENGTH } from '../environment/route.ts';
import { cleanName, decodeState, encodeState, isId, isRoomCode, newId, newRoomCode, showCode, parseClientMessage, parseServerMessage, PROTOCOL, STATE_BYTES } from './protocol.ts';

const state = (change = {}) => ({
  slot: 3, status: 'driving', braking: true, reversing: false, handbrake: true, horn: true, highBeam: true, lightsOff: true, teleport: 200, time: 4294967000,
  position: [-6469.25, 446.123, 1806.5], rotation: [0.1, 0.7, -0.1, 0.7], velocity: [12.34, -1.5, -27.89], spin: [0.123, -2.345, 0.01],
  steer: -0.62, contacts: 0b1011, rpm: 6480, throttle: 0.75, rearOmega: 120.55, routeDistance: 13176.9, ...change,
});
const near = (actual, expected, off, name) => assert.ok(Math.abs(actual - expected) <= off, `${name}: ${actual} is not ${expected}`);

test('emotes pass through both parsers with validated IDs', () => {
  const emote = { t: 'emote', id: 'tarik' };
  assert.deepEqual(parseClientMessage(JSON.stringify(emote)), emote);
  assert.equal(parseClientMessage(JSON.stringify({ ...emote, id: 'unknown' })), null);
  assert.deepEqual(parseServerMessage(JSON.stringify({ ...emote, slot: 3 })), { ...emote, slot: 3 });
});

test('a state survives the trip', () => {
  const sent = state(), data = encodeState(sent), got = decodeState(data);
  assert.equal(data.byteLength, STATE_BYTES);
  for (const key of ['slot', 'status', 'braking', 'reversing', 'handbrake', 'horn', 'highBeam', 'lightsOff', 'teleport', 'time', 'contacts']) assert.equal(got[key], sent[key], key);
  for (let i = 0; i < 3; i++) {
    near(got.position[i], sent.position[i], 0.001, 'position');
    near(got.velocity[i], sent.velocity[i], 0.01, 'velocity');
    near(got.spin[i], sent.spin[i], 0.001, 'spin');
  }
  near(got.steer, sent.steer, 0.01, 'steer');
  near(got.rpm, sent.rpm, 40, 'rpm');
  near(got.throttle, sent.throttle, 0.005, 'throttle');
  near(got.rearOmega, sent.rearOmega, 0.01, 'rear omega');
  near(got.routeDistance, sent.routeDistance, 0.5, 'route distance');
  near(Math.hypot(...got.rotation), 1, 1e-9, 'rotation length');
});

test('every status and an unknown distance survive', () => {
  for (const status of ['driving', 'paused', 'workshop', 'away'])
    assert.equal(decodeState(encodeState(state({ status }))).status, status);
  assert.equal(decodeState(encodeState(state({ routeDistance: null }))).routeDistance, null);
  assert.ok(decodeState(encodeState(state({ routeDistance: ROUTE_LENGTH - 0.01 }))));
});

test('values are clamped, not wrapped', () => {
  const got = decodeState(encodeState(state({ velocity: [400, -400, 0], steer: 9, rpm: 99999, throttle: 4, spin: [0, 99, 0], rearOmega: -900 })));
  near(got.velocity[0], 327.67, 0.001, 'fast');
  near(got.velocity[1], -327.67, 0.02, 'fast back');
  near(got.steer, 1.27, 0.001, 'steer');
  assert.equal(got.rpm, 10200);
  assert.equal(got.throttle, 1);
  near(got.rearOmega, -327.67, 0.02, 'rear omega');
});

test('invalid packets are refused', () => {
  const broken = change => { const data = encodeState(state()); change(new DataView(data)); return decodeState(data); };
  assert.equal(decodeState(new ArrayBuffer(47)), null);
  assert.equal(decodeState(new ArrayBuffer(49)), null);
  assert.equal(broken(view => view.setUint8(0, PROTOCOL - 1)), null, 'version');
  assert.equal(broken(view => view.setUint8(1, 8)), null, 'slot');
  assert.equal(broken(view => view.setFloat32(8, NaN, true)), null, 'NaN');
  assert.equal(broken(view => view.setFloat32(12, Infinity, true)), null, 'infinite');
  assert.equal(broken(view => { for (let i = 20; i < 28; i += 2) view.setInt16(i, 0, true); }), null, 'rotation');
  assert.equal(broken(view => view.setUint16(46, 46800, true)), null, 'beyond the route');
});

test('names are plain and short', () => {
  assert.equal(cleanName('  a\u202Eb\n'), 'ab');
  assert.equal(cleanName('Aiman   Hafiy'), 'Aiman Hafiy');
  assert.equal(cleanName(' \u200B\t '), '');
  assert.equal(cleanName('\u{20BB7}'.repeat(20)), '\u{20BB7}'.repeat(16));
});

test('room codes', () => {
  const codes = new Set(Array.from({ length: 200 }, newRoomCode));
  assert.equal(codes.size, 200);
  for (const code of codes) { assert.match(code, /^[a-km-np-z2-9]{6}$/); assert.ok(isRoomCode(code)); }
  assert.ok(isRoomCode('abcdefghjkmn'), 'links from before the short codes');
  for (const bad of ['', 'abc', 'abcdefg', 'abcde1', 'abcdefghijkl', 'ABCDEF', 'ABCDEFGHJKMN', 'abcdefghijk/', null, 12]) assert.ok(!isRoomCode(bad), String(bad));
});

test('a code is shown in capitals and in threes', () => {
  assert.equal(showCode('k7m2xp'), 'K7M 2XP');
  assert.equal(showCode('abcdefghjkmn'), 'ABC DEF GHJ KMN');
});

test('ids for players and runs stay long', () => {
  assert.match(newId(), /^[a-km-np-z2-9]{12}$/);
  assert.ok(isId(newId()));
  assert.ok(!isId(newRoomCode()));
});

test('client messages are checked', () => {
  const hello = { t: 'hello', v: PROTOCOL, token: 'abcdefgh1234', name: ' Ali ', build: '1000000000' };
  assert.deepEqual(parseClientMessage(JSON.stringify(hello)), { ...hello, name: 'Ali' });
  assert.equal(parseClientMessage(JSON.stringify({ t: 'hello', v: 99 })).v, 99, 'an unknown version can still be told so');
  assert.deepEqual(parseClientMessage('{"t":"ping","at":12.5}'), { t: 'ping', at: 12.5 });
  assert.equal(parseClientMessage(JSON.stringify({ ...hello, token: 'x' })), null);
  assert.equal(parseClientMessage(JSON.stringify({ ...hello, build: '<b>' })), null);
  for (const bad of ['', 'null', '[]', '7', '{', '{"t":"state"}', '{"t":"ping","at":"1"}', JSON.stringify({ ...hello, name: 'x'.repeat(600) })])
    assert.equal(parseClientMessage(bad), null, bad.slice(0, 20));
});

test('server messages are checked', () => {
  const player = { slot: 7, name: 'Ali', build: '1000000000' };
  const full = { t: 'welcome', slot: 0, players: Array.from({ length: 7 }, (_, i) => ({ slot: i + 1, name: '\u{20BB7}'.repeat(16), build: '1000000000' })) };
  assert.deepEqual(parseServerMessage(JSON.stringify(full)), { ...full, race: null });
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: 'join', player })), { t: 'join', player });
  assert.deepEqual(parseServerMessage('{"t":"leave","slot":2}'), { t: 'leave', slot: 2 });
  assert.deepEqual(parseServerMessage('{"t":"pong","at":1,"server":2}'), { t: 'pong', at: 1, server: 2 });
  for (const bad of [{ t: 'leave', slot: 8 }, { t: 'leave', slot: 1.5 }, { t: 'join', player: { ...player, slot: -1 } }, { t: 'join' }, { t: 'welcome', slot: 0 }, { t: 'other' }])
    assert.equal(parseServerMessage(JSON.stringify(bad)), null, JSON.stringify(bad));
});

test('race messages pass both ways, and older sides are understood', () => {
  const race = { id: 5, kind: 'time', route: 'half', road: 'dry', phase: 'countdown', by: 'Ali', closes: 1, go: 8001, racers: [{ grid: 0, slot: 1, name: 'Ali', progress: 60, points: 0, time: null, outcome: 'racing' }] };
  const read = value => parseServerMessage(JSON.stringify(value));
  assert.deepEqual(read({ t: 'race', race }), { t: 'race', race });
  assert.deepEqual(read({ t: 'race', race: null }), { t: 'race', race: null });
  assert.equal(read({ t: 'race', race: { ...race, go: 'x' } }), null);
  assert.deepEqual(read({ t: 'welcome', slot: 0, players: [], race }).race, race);
  assert.equal(read({ t: 'welcome', slot: 0, players: [] }).race, null, 'the server before races');
  assert.equal(read({ t: 'welcome', slot: 0, players: [], race: 5 }).race, null, 'the room matters more than the race');
  assert.deepEqual(parseClientMessage('{"t":"race-start","kind":"drift"}'), { t: 'race-start', kind: 'drift', route: 'full', road: 'dry' });
  assert.equal(parseClientMessage('{"t":"race-start","kind":"x"}'), null);
  const hello = { t: 'hello', v: PROTOCOL, token: 'abcdefgh1234', name: 'Ali', build: '1' };
  assert.equal(parseClientMessage(JSON.stringify({ ...hello, race: 5 })).race, 5);
  assert.equal(parseClientMessage(JSON.stringify({ ...hello, wet: true })).wet, true);
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...hello, wet: 'yes' })), hello);
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...hello, race: 'x' })), hello);
  assert.equal(parseClientMessage(JSON.stringify({ ...hello, packs: true })).packs, true);
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...hello, packs: 1 })), hello);
});

test('hello and welcome say that classes are known', () => {
  const hello = { t: 'hello', v: PROTOCOL, token: 'abcdefgh1234', name: 'Ali', build: '1' };
  assert.equal(parseClientMessage(JSON.stringify({ ...hello, classes: true })).classes, true);
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...hello, classes: 1 })), hello);
  const welcome = { t: 'welcome', slot: 0, players: [], race: null };
  assert.deepEqual(parseServerMessage(JSON.stringify({ ...welcome, classes: true })), { ...welcome, classes: true });
  assert.deepEqual(parseServerMessage(JSON.stringify({ ...welcome, classes: 'yes' })), welcome);
});

test('the longest messages from a page fit', () => {
  const hello = { t: 'hello', v: PROTOCOL, token: 't'.repeat(64), name: '\u{20BB7}'.repeat(16), build: '1'.repeat(16), plate: 'ABCDEFGHIJ', race: 4294967295, key: 'k'.repeat(64), wet: true, packs: true, classes: true };
  const start = { t: 'race-start', kind: 'time', route: 'downhill', road: 'wet', cls: 'S', car: 'civic', setup: 'modded' };
  for (const message of [hello, start]) assert.deepEqual(parseClientMessage(JSON.stringify(message)), message);
});

test('the longest race and welcome stay small enough', () => {
  // Names are counted in code points, so these take twice the room of plain letters on the wire.
  for (const name of ['\u{20BB7}'.repeat(16), '"'.repeat(16)]) {
    const long = 12345.678901234567, clock = 4294967295;
    const plain = Array.from({ length: 8 }, (_, grid) => ({ grid, slot: grid, name, progress: long, points: 1234567.8901234567, time: 1234567.8901234567, outcome: 'finished' }));
    const base = { id: clock, route: 'downhill', road: 'wet', phase: 'finished', by: name, closes: clock, go: clock };
    const evening = Array.from({ length: 16 }, () => ({ grid: null, name, points: 1000, added: 100 })), hits = plain.map(({ grid }) => ({ grid, got: 1000, gave: 1000 }));
    // A pack race never carries car, setup or mode.
    const pack = { ...base, kind: 'pack', route: 'loop', racers: plain, evening, hits };
    const timed = { ...base, kind: 'time', cls: 'S', racers: plain.map(racer => ({ ...racer, car: 'civic', setup: 'modded', mode: 'arcade' })) };
    const players = plain.slice(1).map(({ slot }) => ({ slot, name, build: '1'.repeat(16), plate: 'ABCDEFGHIJ' }));
    for (const race of [pack, timed]) {
      for (const message of [{ t: 'race', race }, { t: 'welcome', slot: 0, players, race, emotes: true, classes: true }]) {
        const text = JSON.stringify(message);
        assert.ok(text.length < 4096, `${message.t} ${race.kind} ${name}: ${text.length}`);
        assert.deepEqual(parseServerMessage(text), message);
      }
    }
  }
});
