import test from 'node:test';
import assert from 'node:assert/strict';
import { sunAt } from './sun.ts';

const at = (day, time) => Date.parse(`${day}T${time}:00+08:00`);
/** Minutes after midnight in Malaysia at which the sun's upper edge touches the horizon. */
function crossing(day, from, to) {
  const start = at(day, '00:00');
  for (let m = from; m < to; m++) if ((sunAt(start + m * 60_000).height > -0.833) !== (sunAt(start + (m + 1) * 60_000).height > -0.833)) return m;
}

test('sunrise and sunset at Genting', () => {
  // Published times for 3.4 N, 101.8 E: 27 December about 7:15 and 19:11, 21 June about 7:03 and 19:23.
  for (const [day, rise, set] of [['2026-12-27', 435, 1151], ['2026-06-21', 423, 1163]]) {
    assert.ok(Math.abs(crossing(day, 360, 500) - rise) <= 4, `${day} rises at ${crossing(day, 360, 500)}`);
    assert.ok(Math.abs(crossing(day, 1080, 1230) - set) <= 4, `${day} sets at ${crossing(day, 1080, 1230)}`);
  }
});

test('night is 0 by day, 1 by night and only grows through the evening', () => {
  assert.equal(sunAt(at('2026-12-27', '13:00')).night, 0);
  assert.equal(sunAt(at('2026-12-27', '23:00')).night, 1);
  assert.equal(sunAt(at('2026-12-27', '03:00')).night, 1);
  let last = 0;
  for (let m = 0; m < 300; m++) {
    const { night } = sunAt(at('2026-12-27', '17:00') + m * 60_000);
    assert.ok(night >= last && night - last < 0.05, `minute ${m}`);
    last = night;
  }
});

test('dusk is warm around sunrise and sunset only', () => {
  assert.equal(sunAt(at('2026-12-27', '13:00')).dusk, 0);
  assert.equal(sunAt(at('2026-12-27', '23:00')).dusk, 0);
  for (const time of ['07:20', '19:05']) assert.ok(sunAt(at('2026-12-27', time)).dusk > 0.8, time);
});
