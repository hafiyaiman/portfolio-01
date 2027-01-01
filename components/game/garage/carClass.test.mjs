import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { formulaPoints } from '../physics/carPoints.ts';
import { classFor, classOf, CLASSES, isClass, LEAST, nearestRide, pointsOf, readRide, RIDES, rideOf, rideText, ridesIn } from './carClass.ts';
import { DEFAULT_BUILD, SETUPS } from './catalog.ts';

test('the table is what the formula gives', () => {
  for (const ride of RIDES) assert.equal(pointsOf(ride), formulaPoints(ride), `${ride.car} ${ride.setup}: write ${formulaPoints(ride)} in carClass.ts`);
  assert.equal(RIDES.length, 17);
});

test('the rides are in the order of the setups', () => {
  assert.deepEqual(RIDES, Object.entries(SETUPS).flatMap(([car, setups]) => setups.map(setup => ({ car, setup }))));
});

test('a class begins at its least points', () => {
  assert.equal(classOf({ car: 'civic', setup: 'modded' }), 'S');
  assert.equal(classOf({ car: 's70', setup: 'modded' }), 'A');
  assert.equal(classOf({ car: 's70', setup: 'stock' }), 'B');
  assert.equal(classOf({ car: 'axia', setup: 'stock' }), 'C');
  for (const cls of CLASSES) assert.ok(new Set(ridesIn(cls).map(({ car }) => car)).size > 1, cls);
  assert.deepEqual([LEAST.S, LEAST.A, LEAST.B, 0].map(classFor), ['S', 'A', 'B', 'C']);
  assert.deepEqual([LEAST.S, LEAST.A, LEAST.B].map(points => classFor(points - 1)), ['A', 'B', 'C']);
});

test('the nearest ride is the same one, then the same car, then the first that fits', () => {
  assert.deepEqual(nearestRide({ car: 'myvi', setup: 'modded' }, 'B'), { car: 'myvi', setup: 'modded' });
  assert.deepEqual(nearestRide({ car: 'myvi', setup: 'modded' }, 'C'), { car: 'myvi', setup: 'stock' });
  assert.deepEqual(nearestRide({ car: 'axia', setup: 'stock' }, 'S'), { car: 's15', setup: 'modded' });
  assert.deepEqual(nearestRide({ car: 'axia', setup: 'stock' }, null), { car: 'axia', setup: 'stock' });
});

test('only rides that exist are read', () => {
  assert.equal(readRide('axia', 'drift'), null);
  assert.equal(readRide('toString', 'stock'), null);
  assert.equal(readRide('axia', undefined), null);
  assert.deepEqual(readRide('s15', 'drift'), { car: 's15', setup: 'drift' });
});

test('a ride is read off a build and written as class and points', () => {
  assert.deepEqual(rideOf({ ...DEFAULT_BUILD, car: 's70' }), { car: 's70', setup: 'modded' });
  assert.equal(rideText({ car: 's70', setup: 'modded' }), 'A 759');
  assert.deepEqual(['S', 'C', 'D', 'toString', null].map(isClass), [true, true, false, false, false]);
  assert.equal(ridesIn(null).length, RIDES.length);
});

/** Every file that a file imports, also through another one. */
function importsOf(name, seen = new Set()) {
  const file = new URL(name, import.meta.url);
  for (const [, path] of fs.readFileSync(file, 'utf8').matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)) {
    const next = path.startsWith('.') ? new URL(path, file).href : path;
    if (seen.has(next)) continue;
    seen.add(next);
    if (path.startsWith('.')) importsOf(next, seen);
  }
  return [...seen];
}

test('the room server uses road geometry without loading the client simulation', () => {
  // Without the folders above the repository, whose names say nothing about it.
  const root = new URL('../../../', import.meta.url).href, named = name => importsOf(name).map(file => file.replace(root, ''));
  const server = named('../../../realtime/worker.ts');
  for (const file of ['garage/carClass.ts', 'garage/catalog.ts', 'awas/awasRule.ts']) assert.ok(server.includes(`components/game/${file}`), file);
  assert.ok(server.includes('components/game/environment/route.ts'));
  assert.ok(!server.some(file => /physics|rapier|garage\/cars\.ts|models\//.test(file)), `${server}`);
  for (const imports of [named('carClass.ts'), named('../awas/awasRule.ts')]) {
    assert.ok(imports.includes('components/game/garage/catalog.ts'));
    assert.ok(!imports.some(file => /physics|three|cars\.ts/.test(file)), `${imports}`);
  }
});
