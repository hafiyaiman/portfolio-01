import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { routeFrame } from '../environment/route.ts';
import { liftOverRoad } from './roadClearance.ts';

/** Where the follow camera would stand without the road under it: `back` m behind the car, 3.6 m above it. */
function behind(distance, back, side = 0) {
  const { point, tangent, right } = routeFrame(distance), flat = new Vector3(tangent.x, 0, tangent.z).normalize();
  return point.clone().addScaledVector(flat, -back).addScaledVector(right, side).add(new Vector3(0, 3.6, 0));
}

test('the camera stays clear of the road behind the car on steep descents', () => {
  for (const distance of [21162, 21690, 21702]) for (const back of [8.5, 10.5]) for (const late of [-8, 0, 8]) {
    const camera = behind(distance, back);
    liftOverRoad(camera, distance + late);
    const road = Math.max(...Array.from({ length: 41 }, (_, i) => routeFrame(distance - 20 + i / 2)).filter(({ point }) => Math.hypot(point.x - camera.x, point.z - camera.z) < 1).map(({ point }) => point.y));
    assert.ok(camera.y - road > 1.9, `${distance} m, ${back} m back: ${camera.y - road} m over the road`);
  }
});

test('on level road, beside the road and far below it the camera is left where it is', () => {
  const places = [[60, behind(60, 8.5)], [3000, behind(3000, 8.5, 20)], [18000, behind(18000, 8.5).add(new Vector3(0, -12, 0))], [0, behind(5, 8.5)]];
  for (const [distance, place] of places) { const before = place.clone(); liftOverRoad(place, distance); assert.deepEqual(place, before); }
});
