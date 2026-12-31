import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeState, encodeState, parseClientMessage, parseServerMessage, readPlace } from '../multiplayer/protocol.ts';
import { parsePacks } from './packMessages.ts';

const LATE = 2 ** 32 - 1, AT = [-12345.6, 1789.1, -10234.5], times = (count, make) => Array.from({ length: count }, (_, i) => make(i));
/** More than a race can hold at once. */
const FULLEST = {
  race: 1_800_000_000, order: times(8, i => i), held: times(8, () => 'payung'), aim: times(8, i => 7 - i),
  taken: times(24, i => ({ row: i, box: i % 4, back: LATE })),
  shields: times(8, grid => ({ grid, until: LATE })),
  spills: times(12, i => ({ id: 100 + i, by: 7, at: AT, from: LATE, until: LATE })),
  flights: times(4, i => ({ id: 100 + i, pack: 'durian', by: i, to: 7 - i, used: LATE, lands: LATE, mark: AT })),
  effects: times(8, grid => ({ grid, what: 'slide', from: LATE, until: LATE })),
  news: times(6, i => ({ id: 100 + i, at: LATE, what: 'blocked', pack: 'monyet', by: 1, to: 2 })),
};

test('the fullest view fits in a message, and arrives as it was sent', () => {
  const text = JSON.stringify({ t: 'packs', packs: FULLEST });
  assert.ok(text.length < 4096, `${text.length}`);
  assert.deepEqual(parseServerMessage(text), { t: 'packs', packs: FULLEST });
});

test('a view that cannot be is refused', () => {
  assert.deepEqual(parsePacks(JSON.parse(JSON.stringify(FULLEST))), FULLEST);
  for (const wrong of [{ held: ['rocket'] }, { order: [8] }, { taken: [{ row: 25, box: 0, back: 1 }] }, { taken: [{ row: 1, box: 4, back: 1 }] }, { news: null }, { effects: [{ grid: 0, what: 'spin', from: 1, until: LATE + 1 }] }])
    assert.equal(parsePacks({ ...FULLEST, ...wrong }), null, JSON.stringify(wrong));
  assert.equal(parsePacks(null), null);
  assert.equal(parseServerMessage(JSON.stringify({ t: 'packs', packs: { ...FULLEST, race: -1 } })), null);
});

test('what a page asks for', () => {
  for (const request of [{ t: 'race-pack-claim', id: 7, row: 24, box: 3 }, { t: 'race-pack-use', id: 7 }, { t: 'race-pack-touch', id: 7, spill: 3 }, { t: 'race-pack-durian', id: 7, flight: 2, hit: false }])
    assert.deepEqual(parseClientMessage(JSON.stringify({ ...request, more: 1 })), request);
  for (const wrong of [{ t: 'race-pack-claim', id: 7, row: 25, box: 0 }, { t: 'race-pack-claim', id: 7, row: 1, box: 4 }, { t: 'race-pack-use' }, { t: 'race-pack-touch', id: 7 }, { t: 'race-pack-durian', id: 7, flight: 2 }, { t: 'race-pack-eat', id: 7 }])
    assert.equal(parseClientMessage(JSON.stringify(wrong)), null, JSON.stringify(wrong));
});

test('the server reads of a car only where it is, and as every page does', () => {
  const state = {
    slot: 2, status: 'paused', braking: true, reversing: false, handbrake: false, horn: true, highBeam: true, lightsOff: true, teleport: 9, time: 5000, position: [100.5, 1700.25, -2000.5], rotation: [0, 0, 0, 1],
    velocity: [1, 2, 3], spin: [0, 0, 0], steer: 0, contacts: 15, rpm: 3000, throttle: 1, rearOmega: 40, routeDistance: 14000.5,
  };
  for (const change of [{}, { routeDistance: null }, { status: 'driving' }, { position: [NaN, 0, 0] }, { position: [2e5, 0, 0] }, { rotation: [0, 0, 0, 0] }, { routeDistance: 24000 }, { slot: 9 }]) {
    const data = encodeState({ ...state, ...change }), read = decodeState(data);
    assert.deepEqual(readPlace(data), read && { status: read.status, teleport: read.teleport, position: read.position, routeDistance: read.routeDistance }, JSON.stringify(change));
  }
  assert.equal(readPlace(new ArrayBuffer(47)), null);
});
