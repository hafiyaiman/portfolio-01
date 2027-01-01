import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { yardAt, yardLevel } from '../environment/hotelDrive.ts';
import { outsideSolids, SCREEN } from '../environment/papanSuhu.ts';
import { papanSuhuPlace } from '../environment/track.ts';
import { besideBay, keepWorkshopCamera, workshopEye, workshopFocus, workshopFov } from './workshopBay.ts';

test('the parked car and temperature display fit the default Workshop framing', () => {
  const eye = workshopEye.clone();
  keepWorkshopCamera(eye, workshopFocus);
  assert.deepEqual(eye.toArray(), workshopEye.toArray(), 'the default camera clears the surrounding scenery');

  const { origin, front } = papanSuhuPlace();
  const right = new Vector3(front.z, 0, -front.x);
  const displayPoint = (x, y) => origin.clone().addScaledVector(front, SCREEN.front)
    .addScaledVector(right, x).add(new Vector3(0, y, 0));
  const display = [-SCREEN.width / 2, SCREEN.width / 2].flatMap(x =>
    [SCREEN.bottom, SCREEN.top].map(y => displayPoint(x, y)));
  const degrees = displayPoint(0, SCREEN.board.top);
  // The ground under the largest car, and its roof, which ends well before the bumpers.
  const car = [-1, 1].flatMap(x =>
    [-1, 1].flatMap(z => [besideBay(1.05 * x, 2.55 * z), besideBay(0.75 * x, 1.4 * z, 1.65)]));
  const landmark = (u, v, height = 0) => {
    const { x, z } = yardAt(u, v);
    return new Vector3(x, yardLevel(x, z) + height, z);
  };
  const bush = landmark(108.6, 34, 0.45);
  const crossing = landmark(122.1, 27.4);
  for (const corner of car.filter((_, index) => index % 2 === 0)) {
    for (let step = 1; step < 30; step++) {
      const p = corner.clone().lerp(eye, step / 30);
      assert.ok(p.y - yardLevel(p.x, p.z) > 1.05 || outsideSolids(p.x, p.z) > 0,
        'the nearby hedge clears the sight line to the bodywork');
    }
  }

  for (const aspect of [0.58, 0.95, 1.2, 1.8]) {
    const camera = new PerspectiveCamera(workshopFov(aspect), aspect, 0.1, 500);
    camera.position.copy(eye);
    camera.lookAt(workshopFocus);
    camera.updateMatrixWorld();
    for (const point of [...display, degrees, ...car]) {
      const { x, y, z } = point.clone().project(camera);
      assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1, `framing at ${aspect}`);
    }
    const carTop = Math.max(...car.map(point => point.clone().project(camera).y));
    const screenBottom = Math.min(...display.map(point => point.clone().project(camera).y));
    assert.ok(screenBottom > carTop, `the display clears the car at ${aspect}`);
    const carCentre = besideBay(0, 0, 0.5).project(camera);
    const island = bush.clone().project(camera);
    const stripe = crossing.clone().project(camera);
    assert.ok(island.x < carCentre.x && island.y > carCentre.y, 'the round island is behind the left side of the car');
    assert.ok(stripe.x > carCentre.x && stripe.x < 1, 'the crossing enters the frame to the right of the car');
  }
});
