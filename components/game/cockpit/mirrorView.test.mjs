import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { GLARE } from '../models/headlights.ts';
import { CARS } from '../garage/cars.ts';
import { FriendLights, highBeams } from '../multiplayer/friendLights.ts';
import { aimMirror, dazzleOf, paneOf } from './mirrorView.ts';

const EYE = new Vector3(-0.34, 1.05, -0.25), BACK = new Vector3(0, -0.03, -1).normalize();
/** A pane 24 by 6 cm, turned so that the eye sees `way` in its middle. */
function pane(center, way) {
  const normal = way.clone().sub(center.clone().sub(EYE).normalize()).normalize(), turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal);
  return { normal, points: [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([x, y]) => new Vector3(x * 0.12, y * 0.03, 0).applyQuaternion(turn).add(center)) };
}
const cameraOf = ({ position, turn, fov, aspect }) => {
  const camera = new PerspectiveCamera(fov, aspect, 0.1, 500);
  camera.position.copy(position);
  camera.quaternion.copy(turn);
  camera.updateMatrixWorld();
  return camera;
};

test('each place on the glass shows what a real mirror shows there', () => {
  for (const center of [new Vector3(0, 1.2, 0.3), new Vector3(-0.85, 0.95, 0.35)]) {
    const { points, normal } = pane(center, BACK), view = aimMirror(points, normal, EYE, BACK, 1), camera = cameraOf(view);
    points.forEach((point, i) => {
      const seen = point.clone().addScaledVector(point.clone().sub(EYE).normalize().reflect(normal), 40).project(camera);
      assert.ok(Math.abs(seen.x / 2 + 0.5 - view.uvs[i * 2]) < 1e-3 && Math.abs(seen.y / 2 + 0.5 - view.uvs[i * 2 + 1]) < 1e-3, `${i}: ${seen.x / 2 + 0.5} ${view.uvs[i * 2]}`);
    });
  }
});

test('a glass that hangs askew is turned to the road behind, and a curved one shows more of it', () => {
  const { points } = pane(new Vector3(0, 1.2, 0.3), new Vector3(0.4, 0.3, -1).normalize()), flat = aimMirror(points, new Vector3(0, 0, -1), EYE, BACK, 1), curved = aimMirror(points, new Vector3(0, 0, -1), EYE, BACK, 1.8);
  const middle = flat.position.clone().addScaledVector(BACK, 50).project(cameraOf(flat));
  assert.ok(Math.hypot(middle.x, middle.y) < 1e-6);
  assert.ok(curved.fov > flat.fov * 1.5);
  assert.ok([...flat.uvs].every(at => at > -1e-6 && at < 1 + 1e-6));
});

test('a glass that is inside out in its file shows the same', () => {
  const { points, normal } = pane(new Vector3(0, 1.2, 0.3), BACK), [out, inside] = [normal, normal.clone().negate()].map(way => aimMirror(points, way, EYE, BACK, 1));
  inside.uvs.forEach((at, i) => assert.ok(Math.abs(at - out.uvs[i]) < 1e-6));
});

test('triangles are sorted to the mirror that they belong to', () => {
  assert.deepEqual([0.02, 0.9, -0.9].map(paneOf), ['middle', 'left', 'right']);
});

test('only a high beam dazzles, more when it is near, and only where the mirror shows it', () => {
  const { points, normal } = pane(new Vector3(0, 1.2, 0.3), BACK), camera = cameraOf(aimMirror(points, normal, EYE, BACK, 1));
  const at = z => ({ position: new Vector3(0, 0.7, z), shine: 1 });
  const near = dazzleOf(camera, [at(-12)]), far = dazzleOf(camera, [at(-120)]);
  assert.ok(near.strength > 0.7 && far.strength > 0 && far.strength < near.strength / 3, `${near.strength} ${far.strength}`);
  assert.ok(near.x > 0.2 && near.x < 0.8);
  assert.equal(dazzleOf(camera, [at(20)]).strength, 0);
  assert.equal(dazzleOf(camera, []).strength, 0);
});

test('a car behind shows its glare to the mirrors, and is known to them while its high beam is on', () => {
  const lights = new FriendLights(highBeams), other = new FriendLights(), eye = new PerspectiveCamera(), pose = { position: new Vector3(0, 0.5, 15), rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI) };
  eye.position.set(0, 1, 0);
  // It looks along -z, and the car comes from behind it.
  eye.updateMatrixWorld();
  for (const [beam, count] of [['low', 0], ['high', 2], ['off', 0]]) {
    lights.begin();
    lights.add(pose, CARS.s15, beam, 1, false, 1, eye, 0);
    lights.end();
    other.begin(); // The Yellow Car's lamps are counted apart.
    assert.equal(highBeams.length, count, beam);
  }
  // Seen from ahead, a card that faces the eye's own way shows its back.
  assert.equal(lights.glare.material.side, 2);
  assert.ok(GLARE.high > GLARE.low);
  lights.dispose();
  other.dispose();
});
