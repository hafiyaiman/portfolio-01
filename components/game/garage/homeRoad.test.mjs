import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { arriving, GONE, homeRoad, leaving, PHOTO } from './homeRoad.ts';

/** The edge lines of the road in the photo, in its pixels: from the hillside round to the front, and back along the guardrail. */
const ASPHALT = [[728, 406], [753, 414], [735, 419], [700, 424], [650, 431], [620, 440], [609, 449], [614, 458], [632, 472], [672, 497], [715, 525], [800, 580], [900, 655], [1000, 735], [1250, 940],
  [1672, 940], [1672, 590], [1300, 535], [1050, 500], [850, 472], [780, 457], [755, 449], [750, 442], [768, 432], [800, 420], [822, 411], [780, 404], [728, 403]];
const inside = ([x, y]) => ASPHALT.reduce((is, [x1, y1], i) => {
  const [x2, y2] = ASPHALT[(i + 1) % ASPHALT.length];
  return (y1 > y) !== (y2 > y) && x < x1 + (x2 - x1) * (y - y1) / (y2 - y1) ? !is : is;
}, false);

/** The box of `.hero` in StartScreen.module.css, and that of the race menu. */
const home = (width, height) => box(width, height, 0.71, 1.28, 0.47, 0.78, 1.075);
const race = (width, height) => box(width, height, 0.66, 1.24, 0.43, 0.75, 1.095);
function box(width, height, vw, vh, tall, taller, right) {
  const w = Math.min(width * vw, height * vh), h = Math.min(width * tall, height * taller);
  return { left: width * right - w, top: height * 0.405 - h * 0.25, width: w, height: h };
}
const phone = (width, height) => ({ left: width * 0.42, top: height * 0.23, width: width * 0.62, height: height * 0.7 });
function road(width, height, box) {
  const camera = new PerspectiveCamera(32, box.width / box.height, 0.1, 1000);
  camera.position.set(-4.2, 1.72, 5.9);
  camera.lookAt(0, 0.68, 0);
  const way = homeRoad({ left: 0, top: 0, width, height }, box, camera);
  const scale = Math.max(width / PHOTO.width, height / PHOTO.height);
  const onPhoto = point => {
    const { x, y } = point.clone().project(camera);
    return [(box.left + (x + 1) / 2 * box.width - (width - PHOTO.width * scale) / 2) / scale, (box.top + (1 - y) / 2 * box.height - (height - PHOTO.height * scale) / 2) / scale];
  };
  return { way, onPhoto };
}

const WINDOWS = [[1280, 720], [1920, 1080], [1920, 940], [1440, 900], [1440, 700], [2560, 1080], [1180, 820]];
for (const [name, place, windows] of [["home", home, WINDOWS], ["race", race, WINDOWS], ["phone", phone, [[844, 390], [667, 375], [932, 430]]]]) for (const [width, height] of windows) {
  test(`${name} at ${width}x${height}: both wheels stay on the asphalt and the car stops without steering`, () => {
    const { way, onPhoto } = road(width, height, place(width, height));
    assert.notEqual(way.points[0].z, -60, 'uses the photo');
    assert.ok(way.getPointAt(1).length() < 1e-6);
    const off = [];
    for (let i = 0; i <= 200; i++) {
      const middle = way.getPointAt(i / 200), { x, z } = way.getTangentAt(i / 200);
      // The wheels, left and right. Beyond 60 m a car is smaller than the line is drawn here.
      for (const side of middle.length() < 60 ? [-0.8, 0.8] : [0]) {
        const spot = onPhoto(middle.clone().add({ x: z * side, y: 0, z: -x * side }));
        if (!inside(spot)) off.push(`${i / 2}% ${spot.map(Math.round).join()}`);
      }
    }
    assert.deepEqual(off, []);
    const parked = way.getTangentAt(1), length = way.getLength();
    for (let left = 0; left <= 9; left++) assert.ok(way.getTangentAt(1 - left / length).dot(parked) > 0.9999, `steers ${left} m before it stops`);
    if (process.env.SHOW) console.log(name, width, height, 'yaw', (Math.atan2(parked.x, parked.z) * 57.3).toFixed(1), 'length', length.toFixed(0));
  });
}

test('a window that shows the car off the road gets a straight way in', () => {
  const { way } = road(390, 844, { left: 8, top: 177, width: 421, height: 234 });
  assert.equal(way.getPointAt(0).z, -60);
  assert.equal(way.getPointAt(0.5).x, 0);
});

test('a car stops softly, and always leaves the picture', () => {
  assert.equal(arriving(0), 0);
  assert.equal(arriving(2), 1);
  for (const from of [0, 40, 80]) {
    assert.equal(leaving(from, 80, 0), from);
    assert.equal(leaving(from, 80, 1), 80 + GONE);
  }
});
