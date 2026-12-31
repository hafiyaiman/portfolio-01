import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readAccessor, readGlb } from './lib/glb.mjs';
import { AREAS, averageColor, sideView } from './build-rainforest.mjs';

const { gltf, views, byteLength } = await readGlb('public/maps/genting/scenery/rainforest.glb');
const base = gltf.images[0];
const image = sharp(`public/maps/genting/scenery/${base.extras.highDetail}`);
const { data: pixels, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const TREE = { Near: 2600, Mid: 700, Far: 130 }, SMALL = { Near: 900, Mid: 260, Far: 60 }, CLUMP = { Mid: 260, Far: 70 };
const PLANTS = [[14, TREE], [19, TREE], [12, TREE], [16, TREE], [4.2, SMALL], [6, SMALL], [2.4, SMALL], [3.5, SMALL],
  [[9, 12], CLUMP], [[9, 12], CLUMP], [15, TREE], [0.7, { Near: 160, Mid: 40 }]];

const meshes = Object.fromEntries(gltf.nodes.map(node => {
  const { primitives } = gltf.meshes[node.mesh];
  assert.equal(primitives.length, 1, node.name);
  const { attributes, indices, material } = primitives[0];
  assert.deepEqual(Object.keys(attributes).sort(), ['COLOR_0', 'NORMAL', 'POSITION', 'TEXCOORD_0'], node.name);
  const read = id => readAccessor(gltf, views, id), rgba = read(attributes.COLOR_0);
  return [node.name, { material, positions: read(attributes.POSITION), normals: read(attributes.NORMAL), uvs: read(attributes.TEXCOORD_0),
    colors: Float32Array.from(rgba, x => x / 255).filter((_, i) => i % 4 < 3), indices: read(indices) }];
}));
const range = (mesh, axis) => {
  const values = mesh.positions.filter((_, i) => i % 3 === axis);
  return [values.reduce((a, b) => Math.min(a, b)), values.reduce((a, b) => Math.max(a, b))];
};

test('every plant detail exists, at the right height, within its triangle limit', () => {
  const expected = PLANTS.flatMap(([, limits], variant) => Object.keys(limits).map(detail => `${detail}_${variant}`));
  assert.deepEqual(Object.keys(meshes).sort(), expected.sort());
  PLANTS.forEach(([height, limits], variant) => {
    const [low, high] = Array.isArray(height) ? height : [height * 0.9, height * 1.1];
    for (const [detail, limit] of Object.entries(limits)) {
      const mesh = meshes[`${detail}_${variant}`], [, top] = range(mesh, 1);
      assert.ok(top >= low && top <= high, `${detail}_${variant} is ${top} m tall`);
      assert.ok(mesh.indices.length / 3 <= limit, `${detail}_${variant} has ${mesh.indices.length / 3} triangles`);
      assert.ok(range(mesh, 1)[0] > -0.6, `${detail}_${variant} reaches below the ground`);
      if (limits === CLUMP) for (const axis of [0, 2]) {
        const [from, to] = range(mesh, axis);
        assert.ok(to - from >= 10 && to - from <= 14, `${detail}_${variant} is ${to - from} m wide`);
      }
    }
  });
});

test('one double-sided alpha-cut material and one texture, under 1.8 MB', async () => {
  assert.equal(gltf.materials.length, 1);
  assert.equal(gltf.images.length, 1);
  assert.equal((await sharp(views[base.bufferView]).metadata()).width, 512);
  assert.equal(info.width, 1024);
  const [material] = gltf.materials;
  assert.equal(material.name, 'Rainforest');
  assert.equal(material.alphaMode, 'MASK');
  assert.equal(material.doubleSided, true);
  assert.equal(material.pbrMetallicRoughness.metallicFactor, 0);
  assert.ok(Object.values(meshes).every(mesh => mesh.material === 0));
  assert.ok(byteLength < 1.8e6, `${byteLength} bytes`);
});

test('a change of detail keeps the outline area and the lit colour', () => {
  PLANTS.forEach(([, limits], variant) => {
    const [first, ...rest] = Object.keys(limits), source = meshes[`${first}_${variant}`], color = averageColor(source, pixels);
    for (const detail of rest) {
      const mesh = meshes[`${detail}_${variant}`];
      for (const yaw of [0, 1.57]) {
        const share = sideView(mesh, pixels, yaw).area / sideView(source, pixels, yaw).area;
        assert.ok(share >= 0.75 && share <= 1.25, `${detail}_${variant} covers ${share.toFixed(2)} of ${first}`);
      }
      averageColor(mesh, pixels).forEach((c, k) => assert.ok(Math.abs(c / color[k] - 1) < 0.12, `${detail}_${variant} channel ${k}: ${(c / color[k]).toFixed(2)}`));
    }
  });
});

test('leaf cut-outs keep their cover in smaller mipmaps', () => {
  const cutoff = gltf.materials[0].alphaCutoff * 255;
  for (const [name, [left, top, width, height]] of Object.entries(AREAS)) {
    const cover = step => {
      let kept = 0, count = 0;
      for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step, count++) {
        let sum = 0;
        for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) sum += pixels[((top + y + dy) * 1024 + left + x + dx) * 4 + 3];
        if (sum / step ** 2 >= cutoff) kept++;
      }
      return kept / count;
    };
    for (const step of [2, 4, 8, 16]) assert.ok(cover(step) / cover(1) > 0.85 && cover(step) / cover(1) < 1.3, `${name} at 1/${step}: ${(cover(step) / cover(1)).toFixed(2)}`);
  }
});
