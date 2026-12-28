import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH, climbFrame } from '../environment/climb.ts';
import { drivingFrame, START_POINTS } from '../environment/route.ts';
import { hasWall, lowerWallAt, medianAt, plazaExtra } from '../environment/toll.ts';
import { ROAD_LENGTH, ROAD_WIDTH, thirdLaneAt } from '../environment/track.ts';
import { gridPlace } from '../physics/placeCar.ts';
import { RaceRun } from '../race/raceRun.ts';
import { boardOf, BOARDS, directionOf, finishOf, FINISH_METRES, isRaceRoute, isRoute, kindOf, LAP_START, lengthOf, LOOP_LINE, LOOP_METRES, placeOf, progressAt, progressNear, RACE_ROUTES, ROUTE_IDS, roadOf, routeOf, START_METRES } from './raceRoutes.ts';
import { soonest, possible } from '../../../realtime/scoreRules.ts';

test('the routes lie on the climb, between places of the game', () => {
  assert.ok(Math.abs(FINISH_METRES - CLIMB_LENGTH) < 0.01);
  assert.equal(RACE_ROUTES.sprint.begin, START_POINTS.gohtong.distance);
  assert.deepEqual(ROUTE_IDS.map(id => Math.round(lengthOf(id) / 100) / 10), [13.1, 8.2, 4.9, 13, 4.8]);
  assert.deepEqual(ROUTE_IDS.map(directionOf), [1, 1, 1, -1, -1]);
  assert.equal(finishOf('full'), FINISH_METRES);
});

test('progress begins at the start line and ends at the finish on every route', () => {
  for (const id of ROUTE_IDS) {
    const { begin, end } = RACE_ROUTES[id];
    assert.equal(progressAt(id, begin), START_METRES);
    assert.ok(Math.abs(progressAt(id, end) - finishOf(id)) < 1e-6);
    for (const d of [100, 4000, 9000]) assert.ok(Math.abs(placeOf(id, progressAt(id, d)) - d) < 1e-6);
  }
});

test('eight cars stand on a straight piece of road, apart, on the side of their direction', () => {
  for (const id of ROUTE_IDS) {
    const cars = Array.from({ length: 8 }, (_, grid) => {
      const { distance, direction, aside } = gridPlace(id, grid), { point, tangent } = drivingFrame(distance, direction);
      assert.equal(direction, directionOf(id));
      return { p: point.add({ x: tangent.z * aside, y: 0, z: -tangent.x * aside }), tangent, distance };
    });
    for (const [i, a] of cars.entries()) for (const b of cars.slice(i + 1)) assert.ok(Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) > 3, id);
    assert.ok(cars[0].tangent.dot(cars[7].tangent) > 0.97, `${id} starts in a bend`);
    // The first row is ahead of the last on the way to the finish.
    assert.ok(Math.abs(RACE_ROUTES[id].end - cars[0].distance) < Math.abs(RACE_ROUTES[id].end - cars[7].distance));
    // Each has room on its own side: 1 m to its sides, up to the wall or the middle of an open road, and to the edge.
    for (const { p, distance } of cars) {
      const way = directionOf(id), { point, right } = climbFrame(distance), across = way * p.clone().sub(point).setY(0).dot(right);
      if (hasWall(distance)) assert.ok(across - 1 > way * (way > 0 ? medianAt(distance) : lowerWallAt(distance)) + 0.3, `${id} at ${distance}: ${across} m across is in the wall`);
      assert.ok(Math.abs(across) + 1 < ROAD_WIDTH / 2 + plazaExtra(distance, Math.sign(across) * way), `${id} at ${distance}: ${across} m across is off the road`);
    }
  }
});

test('a run on each route ends at its own finish, and only driving its way counts', () => {
  for (const id of ROUTE_IDS) {
    const { begin, end } = RACE_ROUTES[id], way = directionOf(id), run = new RaceRun('time', id);
    run.follow(begin - way * 200, 30, 10);
    assert.equal(run.farthest, START_METRES, 'the wrong way is no progress');
    let at = begin, elapsed = 0;
    while (run.time === null && elapsed < 1e6) { at += way * 7; elapsed += 200; run.follow(at, 35, elapsed); }
    assert.ok(Math.abs(run.time - lengthOf(id) / 35 * 1000) < 1, `${id}: ${run.time}`);
    assert.deepEqual([run.missed, run.farthest], [false, finishOf(id)]);
    assert.ok(Math.abs(run.place.distance - end) < 1e-6);
  }
});

test('leaving out a hairpin on the way down puts the car back facing down', () => {
  const run = new RaceRun('time', 'downhill');
  run.follow(13_000, 30, 1000);
  assert.equal(run.missed, true, 'the start itself was 90 m farther up');
  const fair = new RaceRun('time', 'downhill');
  for (let d = 13_090; d > 12_000; d -= 5) fair.follow(d, 30, 1000);
  fair.follow(11_000, 30, 60_000);
  assert.equal(fair.missed, true);
  assert.deepEqual([Math.round(fair.place.distance), fair.place.direction], [12_005, -1]);
  assert.ok(fair.leftOut(11_900) && !fair.leftOut(11_960));
});

test('results of every route have a list of their own, and the old ones stay on the full climb', () => {
  assert.equal(new Set(BOARDS).size, 4 * ROUTE_IDS.length);
  assert.deepEqual([boardOf('time', 'full'), boardOf('drift', 'full')], ['time', 'drift']);
  for (const id of ROUTE_IDS) for (const kind of ['time', 'drift']) assert.deepEqual([kindOf(boardOf(kind, id)), routeOf(boardOf(kind, id))], [kind, id]);
});

test('nobody can be too early on a route, and a good driver is never taken for it', () => {
  for (const id of ROUTE_IDS) {
    let last = -1;
    for (let m = START_METRES; m <= finishOf(id); m += 40) { const now = soonest(m, id); assert.ok(now >= last); last = now; }
    const whole = soonest(finishOf(id), id) / 1000, pace = lengthOf(id) / whole;
    assert.ok(pace > 38 && pace < 60, `${id}: ${whole} s, ${pace} m/s`);
    // 30 m/s all the way is faster than anyone drives these bends.
    const go = 0, mark = s => ({ metres: START_METRES + s * 30, points: 0, at: s * 1000 });
    for (let s = 34; START_METRES + s * 30 < finishOf(id); s += 34) assert.ok(possible(mark(s - 34), mark(s), go, id), `${id} after ${s} s`);
    assert.equal(possible(mark(0), { metres: finishOf(id), points: 0, at: 40_000 }, go, id), false);
  }
});

test('wet races have boards of their own, and the names of the dry ones never change', () => {
  assert.deepEqual(BOARDS.filter(board => roadOf(board) === 'dry'), ['time', 'drift', 'time@half', 'drift@half', 'time@sprint', 'drift@sprint', 'time@descent', 'drift@descent', 'time@downhill', 'drift@downhill']);
  assert.equal(new Set(BOARDS).size, 20);
  assert.equal(boardOf('time', 'full', 'wet'), 'time@full~wet');
  for (const kind of ['time', 'drift']) for (const route of ROUTE_IDS) for (const road of ['dry', 'wet']) {
    const board = boardOf(kind, route, road);
    assert.ok(BOARDS.includes(board));
    assert.deepEqual([kindOf(board), routeOf(board), roadOf(board)], [kind, route, road]);
  }
  assert.equal(boardOf('time', 'half'), 'time@half');
});

test('the loop is one lap with one line, on three lanes and a straight', () => {
  assert.ok(Math.abs(LOOP_METRES - ROAD_LENGTH) < 0.01);
  assert.equal(thirdLaneAt(LOOP_LINE), 1);
  assert.ok(Math.abs(finishOf('loop') - LAP_START - LOOP_METRES) < 0.01);
  assert.equal(directionOf('loop'), 1);
  assert.deepEqual(ROUTE_IDS, ['full', 'half', 'sprint', 'descent', 'downhill']);
  assert.deepEqual([isRoute('loop'), isRaceRoute('loop'), isRaceRoute('half'), isRaceRoute('lap')], [false, true, true, false]);
});

test('a place on the loop is never beyond its end', () => {
  for (let p = START_METRES; p <= finishOf('loop'); p += 7) {
    const place = placeOf('loop', p);
    assert.ok(place >= FINISH_METRES && place < FINISH_METRES + LOOP_METRES, `${p}: ${place}`);
    assert.ok(Math.abs(progressNear('loop', place, p) - p) < 1e-6);
  }
  assert.ok(Math.abs(placeOf('loop', LAP_START) - FINISH_METRES - LOOP_LINE) < 1e-6);
  assert.ok(Math.abs(placeOf('loop', finishOf('loop')) - FINISH_METRES - LOOP_LINE) < 1e-6);
});

test('progress grows through the place where the metres of the loop start again', () => {
  const run = new RaceRun('pack', 'loop');
  for (let p = START_METRES; p < finishOf('loop') + 5; p += 20) run.follow(placeOf('loop', p), 30, 1000 + p * 30);
  assert.ok(run.time !== null && !run.missed);
});

test('rolling back at the start is not a lap, and the climb is not the loop', () => {
  assert.equal(Math.round(progressNear('loop', placeOf('loop', START_METRES) - 5, START_METRES)), START_METRES - 5);
  assert.equal(progressNear('loop', 9000, START_METRES), null);
  const run = new RaceRun('pack', 'loop');
  run.follow(9000, 10, 5000);
  assert.ok(run.missed && run.time === null);
  assert.ok(run.leftOut(9000));
});

test('rolling back over the line counts nothing, and driving on does', () => {
  const run = new RaceRun('pack', 'loop');
  for (const p of [80, 95, 84, 61, 40, 20]) run.follow(placeOf('loop', p), 5, 3000);
  assert.deepEqual([Math.round(run.farthest), run.missed, run.time], [95, false, null]);
  run.follow(placeOf('loop', 120), 5, 9000);
  assert.equal(Math.round(run.farthest), 120);
});

test('a part of the loop left out is missed, also across its end', () => {
  const run = new RaceRun('pack', 'loop', 9100);
  run.follow(placeOf('loop', 9200), 30, 1000);
  assert.deepEqual([run.missed, run.farthest], [true, 9100]);
  assert.ok(Math.abs(run.place.distance - placeOf('loop', 9100)) < 1e-6);
  assert.equal(run.place.direction, 1);
});
