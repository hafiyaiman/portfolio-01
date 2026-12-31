import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CAR_IDS, CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD } from '../garage/catalog.ts';
import { FINISH_METRES, finishOf, LAP_START, LOOP_METRES, placeOf, progressNear } from '../multiplayer/raceRoutes.ts';
import { gripOf } from '../physics/roadGrip.ts';
import { levelledCar } from './levelled.ts';

const CALM = 28, FLAT_OUT = 45, own = id => CARS[id].create({ ...DEFAULT_BUILD, car: id });

/** One lap from a standstill at the line, by the driver of the climb tests. */
async function laps(id) {
  const { brief, car, follow, open } = await import('../physics/climbDriver.mjs');
  const world = await open(FINISH_METRES, FINISH_METRES + LOOP_METRES), done = [];
  for (const aim of [CALM, FLAT_OUT]) for (const surface of [1, gripOf(1)]) {
    const driver = car(world, placeOf('loop', LAP_START), 1, 0, levelledCar(id));
    let farthest = LAP_START;
    driver.assist = 'arcade';
    driver.vehicle.surface = surface;
    const { time, off, upright } = follow(driver, 1, aim, distance => {
      const progress = progressNear('loop', distance, farthest);
      if (progress !== null && progress < farthest + 60) farthest = Math.max(farthest, progress);
      return farthest >= finishOf('loop');
    }, 900);
    console.error(id, aim, surface, brief({ time, off, upright }));
    done.push({ aim, surface, time, off, upright });
    driver.remove();
  }
  return done;
}

if (process.env.LAPS_OF) {
  // A process for each car: one after the other they take minutes.
  console.log(JSON.stringify(await laps(process.env.LAPS_OF)));
  process.exit(0);
}

const lapsElsewhere = id => new Promise((resolve, reject) => {
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const child = spawn(process.execPath, ['--experimental-strip-types', fileURLToPath(import.meta.url)], { env: { ...env, LAPS_OF: id }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', wrong = '';
  child.stdout.on('data', data => { out += data; });
  child.stderr.on('data', data => { wrong += data; });
  child.on('close', code => (code ? reject(new Error(`${id}: ${wrong.slice(-1500)}`)) : resolve(JSON.parse(out))));
});

test('all of them lap the loop equally fast, dry and wet, calm and flat out', async () => {
  const driven = await Promise.all(CAR_IDS.map(lapsElsewhere));
  for (const [i, { aim, surface }] of driven[0].entries()) {
    const times = driven.map(laps => laps[i].time), spread = Math.max(...times) / Math.min(...times);
    console.log(`aim ${aim} m/s, grip ${surface}: ${CAR_IDS.map((id, n) => `${id} ${times[n].toFixed(1)} s`).join(', ')}, spread ${((spread - 1) * 100).toFixed(1)}%`);
    assert.ok(spread < (aim === CALM ? 1.02 : 1.03), `${spread}`);
  }
  for (const [n, laps] of driven.entries()) for (const { off, upright } of laps) assert.ok(off < 4.5 && upright > 0.95, `${CAR_IDS[n]}: ${off} m off, ${upright}`);
});

test('each keeps its own size and wheels', () => {
  for (const id of CAR_IDS) {
    const { spec, mounts } = levelledCar(id), mine = own(id);
    assert.deepEqual(mounts, mine.mounts, id);
    for (const size of ['wheelbase', 'frontTrack', 'rearTrack', 'radius', 'cgHeight']) assert.equal(spec[size], mine.spec[size], `${id} ${size}`);
  }
});

test('none of them drifts, so the Silvia keeps only its look', () => {
  for (const id of CAR_IDS) assert.deepEqual(levelledCar(id).driven, [0, 1], id);
});
