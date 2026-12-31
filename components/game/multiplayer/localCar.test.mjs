import test from 'node:test';
import assert from 'node:assert/strict';
import { honk, turnBeam, localCar, SendClock, stopLocalCar } from './localCar.ts';
import { decodeState, encodeState, lightsOf } from './protocol.ts';

const moving = (change = {}) => ({ ...localCar.state, status: 'driving', velocity: [0, 0, 20], throttle: 0.5, steer: 0, teleport: 0, ...change });
const parked = (change = {}) => moving({ velocity: [0, 0, 0.02], throttle: 0, ...change });
const count = (clock, state, from, to, fps) => {
  let sent = 0;
  for (let t = from; t < to; t += 1000 / fps) if (clock.due(t, state)) sent++;
  return sent;
};
const about = (value, wanted, off = 1) => assert.ok(Math.abs(value - wanted) <= off, `${value} is not about ${wanted}`);

test('15 packets a second at any frame rate', () => {
  for (const fps of [30, 60, 75, 144, 240]) about(count(new SendClock(), moving(), 0, 4000, fps) / 4, 15, 0.6);
});

test('2 a second while parked', () => {
  about(count(new SendClock(), parked(), 0, 4000, 60), 8);
  about(count(new SendClock(), parked({ throttle: 0.4 }), 0, 4000, 60), 60, 3);
  about(count(new SendClock(), parked({ steer: 0.3 }), 0, 4000, 60), 60, 3);
});

test('driving off and jumping show at once', () => {
  const clock = new SendClock();
  assert.ok(clock.due(0, parked()));
  assert.equal(clock.due(100, parked()), false);
  assert.ok(clock.due(116, moving()));
  assert.equal(clock.due(130, moving({ teleport: 1 })), false, 'not above 30 a second');
  assert.ok(clock.due(150, moving({ teleport: 1 })));
  assert.equal(clock.due(184, moving({ teleport: 1 })), false);
});

test('constant jumps stay below 30 a second', () => {
  const clock = new SendClock();
  let sent = 0, teleport = 0;
  for (let t = 0; t < 1000; t += 1000 / 240) if (clock.due(t, moving({ teleport: teleport++ % 256 }))) sent++;
  assert.ok(sent <= 31, `${sent}`);
});

test('no burst after a gap', () => {
  const clock = new SendClock();
  count(clock, moving(), 0, 500, 60);
  assert.ok(count(clock, moving(), 2500, 2600, 60) <= 3);
});

test('other statuses are not sent from frames', () => {
  for (const status of ['paused', 'workshop', 'away']) assert.equal(count(new SendClock(), moving({ status }), 0, 2000, 60), 0, status);
});

test('a stopped car carries no motion', () => {
  Object.assign(localCar.state, { velocity: [0, 0, 20], spin: [0, 2, 0], throttle: 1, rearOmega: 120, contacts: 15, position: [1, 2, 3] });
  stopLocalCar();
  const got = decodeState(encodeState({ ...localCar.state, status: 'paused' }));
  assert.deepEqual([got.velocity, got.spin, got.throttle, got.rearOmega, got.contacts, got.position], [[0, 0, 0], [0, 0, 0], 0, 0, 0, [1, 2, 3]]);
});

test('the horn is sent at once, and a quick tap still sounds', () => {
  const clock = new SendClock();
  assert.ok(clock.due(0, parked()));
  assert.equal(clock.due(50, parked()), false);
  assert.ok(clock.due(66, parked({ horn: true })));
  assert.equal(clock.due(116, parked({ horn: true })), false);
  assert.ok(clock.due(132, parked({ horn: false })), 'and its end');

  honk(true, 1000);
  assert.equal(localCar.state.horn, true);
  honk(false, 1016);
  assert.equal(localCar.state.horn, true, 'a tap of one frame');
  honk(false, 1151);
  assert.equal(localCar.state.horn, false);
  honk(true, 2000);
  honk(true, 5000);
  honk(false, 5016);
  assert.equal(localCar.state.horn, false, 'a long one ends with the finger');
  honk(true, 6000);
  stopLocalCar();
  assert.equal(localCar.state.horn, false, 'pausing ends it');
});

test('in a police car a tap turns the siren and holding sounds the horn', () => {
  const clock = new SendClock(), tap = now => { honk(true, now, true); assert.equal(localCar.state.horn, false); honk(false, now + 80, true); return localCar.state.siren; };
  honk(false, 10000, true);
  assert.equal(localCar.state.siren, 1, 'it starts with the lights on');
  assert.equal(tap(11000), 2);
  assert.equal(decodeState(encodeState(localCar.state)).siren, 2);
  stopLocalCar();
  assert.equal(localCar.state.siren, 1, 'no noise while paused');
  honk(false, 12000, true);
  assert.equal(localCar.state.siren, 2, 'and back afterwards');
  honk(true, 13000, true); honk(true, 13400, true);
  assert.equal(localCar.state.horn, true);
  honk(false, 13416, true);
  assert.deepEqual([localCar.state.horn, localCar.state.siren], [false, 2]);
  assert.equal(tap(14000), 0);
  assert.equal(tap(15000), 1);
  honk(false, 16000);
  assert.equal(localCar.state.siren, 0, 'other cars have none');
  assert.ok(clock.due(0, parked({ siren: 0 })));
  assert.ok(clock.due(66, parked({ siren: 2 })), 'sent at once');
});

test('a tap goes from low to high to off, and holding only flashes', () => {
  const at = (down, now) => { turnBeam(down, now); return lightsOf(localCar.state); };
  const tap = now => { at(true, now); return at(false, now + 80); };
  const hold = now => { at(true, now); return [at(true, now + 800), at(false, now + 816)]; };
  assert.equal(at(false, 0), 'low');
  assert.deepEqual(hold(1000), ['high', 'low'], 'a flash');
  assert.equal(at(true, 3000), 'high', 'at once');
  assert.equal(at(false, 3080), 'high', 'a tap leaves it on');
  assert.deepEqual(hold(4000), ['low', 'high'], 'with the high beam on, holding dips it');
  stopLocalCar();
  assert.equal(lightsOf(localCar.state), 'high', 'pausing keeps it');
  assert.equal(tap(6000), 'off');
  assert.deepEqual(hold(7000), ['high', 'off'], 'dark cars can flash too');
  assert.equal(at(true, 9000), 'off', 'turning them on must not show the high beam first');
  assert.equal(at(true, 9080), 'off');
  assert.equal(at(false, 9096), 'low');
  assert.equal(tap(10000), 'high');
  assert.equal(at(true, 11000), 'high', 'turning them off does not pass the low beam');
  assert.equal(at(false, 11080), 'off');
  assert.equal(tap(12000), 'low');
});

test('in a hunt every tap is a flash, and the lights are as before afterwards', () => {
  const at = (down, now, hunting) => { turnBeam(down, now, hunting); return lightsOf(localCar.state); };
  const before = at(false, 20000, false);
  for (const now of [21000, 22000, 23000]) {
    assert.equal(at(true, now, true), 'high');
    assert.equal(at(false, now + 50, true), 'high', 'long enough to see');
    assert.equal(at(false, now + 500, true), 'low');
  }
  at(true, 24000, true);
  assert.equal(at(false, 24050, false), before, 'the hunt ended while it was pressed');
});

test('the high beam is sent at once', () => {
  const clock = new SendClock();
  assert.ok(clock.due(0, parked({ highBeam: false })));
  assert.equal(clock.due(66, parked({ highBeam: false })), false);
  assert.ok(clock.due(100, parked({ highBeam: true })));
  assert.equal(clock.due(150, parked({ highBeam: true })), false);
  assert.ok(clock.due(190, parked({ highBeam: false, lightsOff: true })));
});
