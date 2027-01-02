import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { putBush, putHedge } from './hedge.mjs';
import { Mesh } from './roadside.mjs';

const uv = { leaves: { u0: 0, v0: 0, u1: 1, v1: 1 } };
/** Middle and direction of every face of the body. Sprigs are loose, their three corners follow each other. */
const faces = ({ positions: p, indices }) => Array.from({ length: indices.length / 3 }, (_, i) => i).filter(i => indices[i * 3 + 1] !== indices[i * 3] + 1 || indices[i * 3 + 2] !== indices[i * 3] + 2).map(i => {
  const [a, b, c] = [0, 1, 2].map(k => new Vector3(...p.slice(indices[i * 3 + k] * 3, indices[i * 3 + k] * 3 + 3)));
  return { middle: a.clone().add(b).add(c).divideScalar(3), normal: b.clone().sub(a).cross(c.clone().sub(a)) };
}).filter(({ normal }) => normal.length() > 1e-5);

test('hedges of any length are round at both ends and look outward everywhere', () => {
  for (let long = 2; long < 40; long += 1.37) {
    const mesh = new Mesh(uv);
    putHedge(mesh, [0, long].map(x => ({ x, z: 0, half: 0.5, high: 1 })), () => 0, { seed: 7 });
    for (const list of [mesh.positions, mesh.normals, mesh.colors, mesh.uvs]) assert.ok(list.every(Number.isFinite), `${long} m`);
    for (const { middle, normal } of faces(mesh)) assert.ok(normal.dot(middle.clone().sub(new Vector3(Math.max(0.6, Math.min(long - 0.6, middle.x)), 0.3, 0))) > 0, `${long} m: a face at ${middle.toArray()} looks in`);
  }
});

test('without sprigs nothing sticks out of a hedge', () => {
  const reach = sprigs => {
    const mesh = new Mesh(uv);
    putHedge(mesh, [0, 20].map(x => ({ x, z: 0, half: 0.17, high: 0.7 })), () => 0, { low: 0.05, seed: 7, sprigs });
    return { wide: Math.max(...mesh.positions.filter((_, i) => i % 3 === 2).map(Math.abs)), high: Math.max(...mesh.positions.filter((_, i) => i % 3 === 1)) };
  };
  const clipped = reach(false);
  assert.ok(clipped.wide <= 0.18 && clipped.high <= 0.73, JSON.stringify(clipped));
  assert.ok(reach(true).wide > clipped.wide + 0.03);
});

test('a clipped ball looks outward everywhere', () => {
  for (let seed = 1; seed < 20; seed++) {
    const mesh = new Mesh(uv);
    putBush(mesh, new Vector3(), 0.9, seed);
    for (const { middle, normal } of faces(mesh)) assert.ok(normal.dot(middle.sub(new Vector3(0, 0.765, 0))) > 0, `bush ${seed}`);
  }
});
