import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { S15Vehicle } from './s15Physics.ts';
import { S70Vehicle } from './s70Physics.ts';
import { StartHold } from './startHold.ts';

const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120;

for (const [name, vehicle] of [['S15', new S15Vehicle('drift')], ['S70', new S70Vehicle('modded')]]) test(`the ${name} revs on the start line, stays there and drives off`, () => {
  // The start line lies on a slope.
  const slope = 4 * Math.PI / 180, world = new R.World({ x: 0, y: -9.81 * Math.cos(slope), z: -9.81 * Math.sin(slope) });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0));
  const { mass, inertia, cgHeight } = vehicle.spec;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(3, cgHeight + 0.25, 5).setCanSleep(false));
  world.createCollider(R.ColliderDesc.cuboid(0.8, 0.1, 2.1).setMassProperties(mass, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  const hold = new StartHold();
  const step = (throttle, held) => {
    vehicle.step(body, world, R, { steer: 0.5, throttle, braking: 0, handbrake: false, direction: 1, gear: 1, shifting: false, assistLevel: 'sport' }, dt);
    if (held) hold.step(body);
    world.step();
  };
  try {
    for (let i = 0; i < 960; i++) {
      step(i < 240 ? 0 : 1, true);
      const { x, z } = body.translation();
      assert.ok(Math.hypot(x - 3, z - 5) < 0.01, `${i}: ${x} ${z}`);
    }
    assert.ok(vehicle.rpm > 2000, `${vehicle.rpm}`);
    assert.equal(vehicle.grounded, 4);
    const { y, w } = body.rotation();
    assert.ok(Math.abs(2 * Math.atan2(y, w)) < 0.02, 'it does not turn on the spot');
    hold.release();
    for (let i = 0; i < 240; i++) step(1, false);
    assert.ok(body.translation().z > 9, `${body.translation().z}`);
    hold.step(body);
    assert.ok(body.translation().z > 9, 'the next hold is where the car is then');
  } finally { world.free(); }
});
