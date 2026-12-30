import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Float32BufferAttribute, BufferGeometry, PerspectiveCamera, Vector3 } from "three";
import { Occluder, TerrainOcclusion } from "./terrainOcclusion.ts";

const box = (x, y, z, size = 0.2) => new Box3(
  new Vector3(x - size, y - size, z - size),
  new Vector3(x + size, y + size, z + size),
);
const wall = (indices = [0, 1, 2, 0, 2, 3], z = -6) => new Occluder(new BufferGeometry()
  .setAttribute("position", new Float32BufferAttribute([-2, -2, z, 2, -2, z, 2, 2, z, -2, 2, z], 3))
  .setIndex(indices));
const camera = () => new PerspectiveCamera(60, 16 / 9, 0.1, 200);

test("a continuous opaque surface hides the whole bounds, including across a triangle seam", () => {
  const depth = new TerrainOcclusion();
  depth.begin(camera());
  depth.add(wall());
  assert.equal(depth.hides(box(0, 0, -12)), true);
  assert.equal(depth.hides(box(0, 0, -5)), false);
  assert.equal(depth.hides(box(4, 0, -12, 0.5)), false);
});

test("open edges, backfaces and clipped faces cannot hide geometry", () => {
  const depth = new TerrainOcclusion();
  depth.begin(camera());
  depth.add(wall([0, 1, 2]));
  assert.equal(depth.hides(box(0, 0, -12)), false);
  depth.add(wall([0, 2, 1, 0, 3, 2]));
  assert.equal(depth.hides(box(-2, 2, -12)), false);
  depth.add(wall(undefined, -0.05));
  assert.equal(depth.hides(box(0, 0, -12)), false);
  assert.equal(depth.hides(box(0, 0, -0.1)), false);
});

test("a camera cut discards the old occlusion and uses the new view", () => {
  const depth = new TerrainOcclusion(), eye = camera();
  const terrain = wall();
  depth.begin(eye);
  depth.add(terrain);
  assert.equal(depth.hides(box(0, 0, -12)), true);
  eye.position.x = 10;
  eye.lookAt(0, 0, -12);
  depth.begin(eye);
  depth.add(terrain);
  assert.equal(depth.hides(box(0, 0, -12)), false);
});
