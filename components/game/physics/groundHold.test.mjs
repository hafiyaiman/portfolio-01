import assert from "node:assert/strict";
import test from "node:test";
import { GroundHold } from "./groundHold.ts";

const ZERO = { x: 0, y: 0, z: 0 };

function fakeBody(linvel, angvel = ZERO) {
  const body = {
    lin: { ...linvel }, ang: { ...angvel }, gravity: 1,
    linvel: () => ({ ...body.lin }), angvel: () => ({ ...body.ang }),
    setLinvel: (v) => { body.lin = { ...v }; }, setAngvel: (v) => { body.ang = { ...v }; },
    setGravityScale: (g) => { body.gravity = g; },
  };
  return body;
}

test("a car on loaded ground is left alone", () => {
  const body = fakeBody({ x: 5, y: 0, z: 30 });
  assert.equal(new GroundHold().step(body, true), false);
  assert.deepEqual(body.lin, { x: 5, y: 0, z: 30 });
  assert.equal(body.gravity, 1);
});

test("the car stops without ground and gets its motion back afterwards", () => {
  const body = fakeBody({ x: 5, y: -1, z: 30 }, { x: 0, y: 0.4, z: 0 });
  const hold = new GroundHold();
  for (let i = 0; i < 3; i++) {
    assert.equal(hold.step(body, false), true);
    assert.deepEqual([body.lin, body.ang, body.gravity], [ZERO, ZERO, 0]);
  }
  // Rapier raycasts only see new ground after one more world step.
  assert.equal(hold.step(body, true), true);
  assert.equal(hold.step(body, true), false);
  assert.deepEqual([body.lin, body.ang, body.gravity], [{ x: 5, y: -1, z: 30 }, { x: 0, y: 0.4, z: 0 }, 1]);
});

test("ground that disappears again before release keeps holding", () => {
  const body = fakeBody({ x: 0, y: 0, z: 20 });
  const hold = new GroundHold();
  hold.step(body, false);
  hold.step(body, true);
  assert.equal(hold.step(body, false), true);
  assert.equal(hold.step(body, true), true);
  assert.equal(hold.step(body, true), false);
  assert.equal(body.lin.z, 20);
});

test("a car moved during a hold does not get its old motion back", () => {
  const body = fakeBody({ x: 0, y: 0, z: 40 });
  const hold = new GroundHold();
  hold.step(body, false);
  body.setLinvel(ZERO);
  hold.moved(body);
  hold.step(body, true);
  hold.step(body, true);
  assert.deepEqual(body.lin, ZERO);
  assert.equal(body.gravity, 1);
});
