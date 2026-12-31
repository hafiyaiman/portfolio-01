import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { keepInTunnel } from '../camera/tunnelView.ts';
import { RouteTracker } from '../physics/routeTracker.ts';
import { StrayWatch } from '../physics/strayWatch.ts';
import { baysOn, ceilingLevel, climbed, FLOOR_NUMBERS, floorLevel, FLOORS, inSlab, isStrip, lampsOn, outsideParkingSolids, outsideShaft, outsideWest, PARKED, parkingAt, STOREY, wayOn } from './parkingFloors.ts';
import { parkingFloor, parkingSigns } from './parkingModels.ts';
import { spotAt, spotFrame } from './parkingSpot.ts';
import { outsideBuilding, PARKING_RAMP, roofLevel } from './roofDeck.ts';
import { resortFrame, roadLength } from './resortRoads.ts';
import { underRoof } from './roofs.ts';
import { RISE, STRIP, WEST_RAMP } from './roofStrip.ts';
import { roadSurfaceHeightAt } from './track.ts';

const { foot, top, z: mid } = PARKING_RAMP;
/** Places every half metre along a line. */
const along = line => line.slice(1).flatMap(([bx, bz], i) => { const [ax, az] = line[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2); return Array.from({ length: n }, (_, k) => [ax + (bx - ax) * k / n, az + (bz - az) * k / n]); });
const built = Object.fromEntries(FLOOR_NUMBERS.map(floor => [floor, parkingFloor(floor)]));
/** Heights at which a plumb line meets the faces of some meshes. */
function heights(geometries, x, z) {
  const found = [];
  for (const { attributes: { position: { array: p } } } of geometries) for (let i = 0; i < p.length; i += 9) {
    const area = (p[i + 5] - p[i + 8]) * (p[i] - p[i + 6]) + (p[i + 6] - p[i + 3]) * (p[i + 2] - p[i + 8]);
    if (Math.abs(area) < 1e-6) continue;
    const u = ((p[i + 5] - p[i + 8]) * (x - p[i + 6]) + (p[i + 6] - p[i + 3]) * (z - p[i + 8])) / area, v = ((p[i + 8] - p[i + 2]) * (x - p[i + 6]) + (p[i] - p[i + 6]) * (z - p[i + 8])) / area;
    if (Math.min(u, v, 1 - u - v) >= -1e-6) found.push(p[i + 1] * u + p[i + 4] * v + p[i + 7] * (1 - u - v));
  }
  return found;
}

test('the road from below meets the lowest floor', () => {
  const { x, z } = resortFrame('roofLower', roadLength('roofLower'));
  assert.ok(outsideBuilding(x, z) < 0 && Math.abs(roadSurfaceHeightAt(x, z) - floorLevel(FLOORS, x, z)) < 0.06, `${roadSurfaceHeightAt(x, z) - floorLevel(FLOORS, x, z)}`);
});

test('short ramps lead to and fro between a deck and a strip half a storey apart, from the bottom to the roof', () => {
  const west = (WEST_RAMP.from + WEST_RAMP.to) / 2, out = 0.01;
  assert.ok(climbed(foot) === 0 && climbed(top) === 1 && STOREY === 2 * RISE);
  let steepest = 0;
  for (const floor of FLOOR_NUMBERS) {
    // From the strip of a floor up to the deck above it, and there on to its strip.
    const ramps = [[t => [foot - out + (top - foot + 2 * out) * t, mid], floor, floor - 1], ...(floor < FLOORS ? [[t => [west, WEST_RAMP.foot + out - (WEST_RAMP.foot - WEST_RAMP.top + 2 * out) * t], floor, floor]] : [])];
    for (const [at, from, to] of ramps) {
      const level = t => t === 1 ? floorLevel(to, ...at(1)) : floorLevel(from, ...at(t));
      const slope = roofLevel(...at(1)) - roofLevel(...at(0));
      assert.ok(Math.abs(level(1) - level(0) - slope - RISE) < 0.01, `floor ${floor}: ${level(1) - level(0)} m`);
      for (let k = 0; k < 32; k++) steepest = Math.max(steepest, (level((k + 1) / 32) - level(k / 32)) * 32 / Math.hypot(at(1)[0] - at(0)[0], at(1)[1] - at(0)[1]));
    }
  }
  assert.ok(steepest < 0.16, `${steepest}`);
  console.log(`steepest ramp ${(steepest * 100).toFixed(1)}%`);
});

test('every floor has bays, parked cars and free ones', () => {
  for (const floor of FLOOR_NUMBERS) {
    const bays = baysOn(floor), cars = PARKED.filter(car => car.floor === floor);
    assert.ok(bays.length > (floor === FLOORS ? 30 : 150) && cars.length > bays.length * 0.15 && cars.length < bays.length * 0.65, `${cars.length} cars in ${bays.length} bays on floor ${floor}`);
    assert.ok(cars.some(({ x, z }) => isStrip(x, z)) && (floor === FLOORS || cars.some(({ x, z }) => !isStrip(x, z))), 'on both halves');
    console.log(`floor ${floor}: ${cars.length} cars in ${bays.length} bays`);
  }
});

test('the way over every floor and its ramps are free of walls, pillars and cars, with headroom', () => {
  for (const floor of FLOOR_NUMBERS) {
    const above = [built[floor].seen, built[floor].solid, built[floor].drive, ...(floor > 1 ? [built[floor - 1].seen, built[floor - 1].solid, built[floor - 1].drive] : [])];
    for (const [x, z] of [...along(wayOn(floor)), ...along([[foot, mid], [top, mid]])]) {
      const ramp = Math.min(outsideShaft(x, z), outsideWest(x, z)) < 1;
      if (outsideBuilding(x, z) < -3) assert.ok(outsideParkingSolids(floor, x, z) > (ramp ? 0 : 2.2) || ramp, `floor ${floor} at ${x}, ${z}: ${outsideParkingSolids(floor, x, z)}`);
      for (const [dx, dz] of [[0.01, 0.01], [0, 1.4], [0, -1.4], [1.4, 0], [-1.4, 0]]) {
        const level = floorLevel(floor, x + dx, z + dz);
        if (Number.isNaN(level) || outsideBuilding(x + dx, z + dz) > -0.4 || Math.abs(outsideShaft(x + dx, z + dz)) < 0.02) continue;
        for (const y of heights(above, x + dx, z + dz)) assert.ok(y < level + 0.12 || y > level + 2.5, `floor ${floor}, ${(y - level).toFixed(2)} m over ${(x + dx).toFixed(1)}, ${(z + dz).toFixed(1)}`);
      }
    }
  }
});

test('cars drive on every floor and ramp where the game counts it to be', () => {
  for (const floor of FLOOR_NUMBERS) for (let x = 850; x < 1000; x += 7.3) for (let z = -1674; z < -1566; z += 6.1) {
    const level = floorLevel(floor, x, z);
    if (Number.isNaN(level) || outsideBuilding(x, z) > -0.5 || Math.min(Math.abs(outsideShaft(x, z)), Math.abs(outsideWest(x, z)), Math.abs(z - STRIP.front)) < 0.1) continue;
    const found = heights([built[floor].drive], x, z);
    assert.ok(found.some(y => Math.abs(y - level) < 0.03), `floor ${floor} at ${x}, ${z}: ${found.map(y => (y - level).toFixed(2))}`);
    const at = parkingAt(x, level + 0.5, z);
    assert.ok(at?.floor === floor && Math.abs(at.level - level) < 1e-9);
    if (floor > 1 || outsideShaft(x, z) > 0) assert.ok(underRoof(x, level + 1, z), 'no rain');
    assert.ok(inSlab(x, level - 0.1, z, 0));
  }
  assert.equal(parkingAt(910, roofLevel(910, -1600) + 0.5, -1600), null, 'the roof is no floor');
  assert.equal(underRoof(910, roofLevel(910, -1600) + 0.5, -1600), false);
  assert.equal(parkingAt(800, 455, -1666), null);
});

test('a car is put back on its own floor, clear of everything, and never on a ramp', () => {
  for (const floor of FLOOR_NUMBERS) for (const [x, z] of [[855, -1665], [900, -1616], [930, -1590.5], [947, mid], [941, mid], [954, mid], [990, -1610], [884, -1581], [876.5, -1638], [905, -1633]]) {
    if (Number.isNaN(floorLevel(floor, x, z)) || floor === FLOORS && outsideWest(x, z) < 0) continue;
    const y = floorLevel(floor, x, z) + 0.5, spot = spotAt({ x, y, z }, { x: 1, z: 0 });
    assert.ok(spot?.floor === floor && outsideShaft(spot.x, spot.z) > 2.3 && outsideWest(spot.x, spot.z) > 2.3 && outsideParkingSolids(floor, spot.x, spot.z) >= 2.4 && Math.hypot(spot.x - x, spot.z - z) < 25, `floor ${floor} at ${x}, ${z}: ${JSON.stringify(spot)}`);
    assert.equal(spotFrame(spot).point.y, floorLevel(floor, spot.x, spot.z));
    const second = spotAt({ x, y, z }, { x: 1, z: 0 }, 0, [spot]);
    assert.ok(second && Math.hypot(second.x - spot.x, second.z - spot.z) >= 4.8);
  }
});

test('a car may stand anywhere in the car park and on its roof without being brought back', () => {
  for (const [floor, x, z] of [0, ...FLOOR_NUMBERS].flatMap(floor => [[855, -1664], [905, -1607], [930, -1624], [990, -1610], [940, -1590], [947, mid], [876.5, -1638], [905, -1634]].map(p => [floor, ...p]))) {
    const level = floorLevel(floor, x, z);
    if (Number.isNaN(level)) continue;
    const position = new Vector3(x, level + 0.5, z), tracker = new RouteTracker(9000), watch = new StrayWatch();
    for (let t = 0; t < 12; t += 0.1) { tracker.follow(position, { x: 0, z: 0 }, 0, 0.1); assert.ok(!watch.step(tracker.off, 0.1, position), `floor ${floor} at ${x}, ${z}: after ${t.toFixed(1)} s, ${tracker.off.toFixed(0)} m off`); }
  }
});

test('the camera stays under the ceiling and within the walls', () => {
  for (const floor of FLOOR_NUMBERS) for (const [x, z] of along(wayOn(floor)).filter((_, i) => i % 5 === 0)) for (let a = 0; a < 6.3; a += 0.7) {
    if (outsideBuilding(x, z) > -1.5) continue;
    const car = new Vector3(x, floorLevel(floor, x, z) + 0.6, z), camera = keepInTunnel(new Vector3(x + Math.cos(a) * 6.5, car.y + 4.5, z + Math.sin(a) * 6.5), car);
    const ceiling = ceilingLevel(floor, camera.x, camera.z);
    assert.ok(outsideBuilding(camera.x, camera.z) < -0.4 && !inSlab(camera.x, camera.y, camera.z, 0) && (Number.isNaN(ceiling) || camera.y < ceiling), `floor ${floor} at ${x}, ${z}`);
  }
});

test('lamps hang under every ceiling, signs can be read from outside, and every face has a place and a light', () => {
  for (const floor of FLOOR_NUMBERS) {
    assert.ok(lampsOn(floor).length > 10);
    for (const [name, made] of Object.entries({ ...built[floor], signs: parkingSigns(floor) })) {
      const { position: { array: p }, normal: { array: n }, color: { array: c } } = made.attributes;
      assert.ok(p.every(Number.isFinite) && n.every(Number.isFinite) && c.every(v => v > 0 && v <= 1), `${name} of floor ${floor}`);
      if (name !== 'signs' && name !== 'drive' && name !== 'paint') continue;
      for (let i = 0; i < p.length; i += 9) {
        const u = [0, 1, 2].map(k => p[i + 3 + k] - p[i + k]), v = [0, 1, 2].map(k => p[i + 6 + k] - p[i + k]), cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (name === 'signs') assert.ok(cross[0] * n[i] + cross[1] * n[i + 1] + cross[2] * n[i + 2] > 0, `sign ${i / 9} of floor ${floor}`);
        else assert.equal(n[i + 1], 1);
      }
    }
  }
});

test('a camera right below a ceiling counts for the floor under it, so that this floor is drawn', () => {
  for (const [x, z] of [[862, -1662], [926, -1638], [940, -1624.6], [950, -1638], [876, -1640]]) for (const floor of FLOOR_NUMBERS) {
    const level = floorLevel(floor, x, z);
    if (Number.isNaN(level)) continue;
    for (let y = level + 0.5; y < ceilingLevel(floor, x, z); y += 0.1) assert.equal(parkingAt(x, y, z, 0)?.floor, floor, `${x}, ${z}, ${(y - level).toFixed(1)} m over floor ${floor}`);
  }
});
