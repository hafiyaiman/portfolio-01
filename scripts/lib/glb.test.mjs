import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createGlb, isLeafCards, packGlb, parseGlb, readAccessor, readGlb, simplifyIndices, simplifyMesh,
  simplifyPrimitive, thinLeafCards, writeGlb,
} from './glb.mjs';
import { loadGeometryGLB } from '../load-gltf-geometry.mjs';

function grid(size, height = () => 0) {
  const positions = [], normals = [], uvs = [], colors = [], indices = [];
  for (let z = 0; z <= size; z++) for (let x = 0; x <= size; x++) {
    positions.push(x, height(x, z), z); normals.push(0, 1, 0);
    uvs.push(x / size, z / size); colors.push(x / size, z / size, 0.5);
  }
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    const a = z * (size + 1) + x, b = a + 1, c = a + size + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  return { positions, normals, uvs, colors, indices };
}
function cards(count) {
  const positions = [], indices = [];
  for (let c = 0; c < count; c++) {
    positions.push(c * 10, 0, 0, c * 10 + 1, 0, 0, c * 10 + 1, 1, 0, c * 10, 1, 0);
    indices.push(...[0, 1, 2, 0, 2, 3].map(v => c * 4 + v));
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
const near = (actual, expected) => {
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < expected.length; i++) assert.ok(Math.abs(actual[i] - expected[i]) < 1e-6, `${i}: ${actual[i]} vs ${expected[i]}`);
};
const points = positions => {
  const set = new Set();
  for (let i = 0; i < positions.length; i += 3) set.add(Array.from(positions.slice(i, i + 3)).join());
  return set;
};
// Edges used by one triangle only, by position, so the result does not depend on vertex order.
function border({ positions, indices }) {
  const key = v => Array.from(positions.slice(v * 3, v * 3 + 3)).join(), edges = new Map();
  for (let i = 0; i < indices.length; i += 3) for (let e = 0; e < 3; e++) {
    const edge = [key(indices[i + e]), key(indices[i + (e + 1) % 3])].sort().join('|');
    edges.set(edge, (edges.get(edge) ?? 0) + 1);
  }
  return [...edges].filter(([, uses]) => uses === 1).map(([edge]) => edge).sort();
}
async function inTempDir(run) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'glb-test-'));
  try { await run(dir); } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

test('a generated GLB round-trips through writeGlb and loadGeometryGLB', () => inTempDir(async dir => {
  const mesh = grid(4), glb = createGlb();
  const paint = glb.addMaterial({ name: 'Paint' });
  const meshId = glb.addMesh({ ...mesh, name: 'Quad', material: paint });
  const root = glb.addNode({ name: 'Root', translation: [10, 0, 0], extras: { cell: [1, -2] } });
  glb.addNode({ name: 'Child', parent: root, mesh: meshId, scale: [2, 2, 2], extras: { kind: 'flat' } });
  const { gltf, views } = glb.build();
  const file = path.join(dir, 'grid.glb');
  const size = await writeGlb(file, gltf, views);
  const bytes = await fs.readFile(file);
  assert.equal(bytes.length, size);
  assert.equal(bytes.readUInt32LE(8), size);

  const { scene } = await loadGeometryGLB(bytes);
  scene.updateMatrixWorld(true);
  const parent = scene.getObjectByName('Root'), child = scene.getObjectByName('Child');
  assert.deepEqual(parent.userData.cell, [1, -2]);
  assert.equal(child.parent, parent);
  assert.equal(child.userData.kind, 'flat');
  assert.deepEqual(child.matrixWorld.toArray(), [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 10, 0, 0, 1]);
  const { attributes, index } = child.geometry;
  near(attributes.position.array, mesh.positions);
  near(attributes.normal.array, mesh.normals);
  near(attributes.uv.array, mesh.uvs);
  assert.equal(attributes.color.itemSize, 3);
  near(attributes.color.array, mesh.colors);
  assert.ok(index.array instanceof Uint16Array);
  assert.deepEqual([...index.array], mesh.indices);
}));

test('readGlb undoes the compression writeGlb applies', () => inTempDir(async dir => {
  const glb = createGlb();
  glb.addNode({ name: 'Grid', mesh: glb.addMesh(grid(8)) });
  const { gltf, views } = glb.build();
  const before = JSON.stringify(gltf), file = path.join(dir, 'grid.glb');
  await writeGlb(file, gltf, views);
  assert.equal(JSON.stringify(gltf), before, 'writeGlb must not change its input');
  const again = await readGlb(file);
  assert.deepEqual(again.views, views);
  assert.deepEqual(again.gltf.accessors, gltf.accessors);
  assert.ok(!again.gltf.extensionsRequired);
  assert.deepEqual(packGlb(again.gltf, again.views), await fs.readFile(file));
}));

test('index width follows the vertex count', async () => {
  for (const [size, Type] of [[254, Uint16Array], [255, Uint32Array]]) {
    const { positions, indices } = grid(size), glb = createGlb();
    glb.addNode({ name: 'Big', mesh: glb.addMesh({ positions, indices }) });
    const { gltf, views } = glb.build();
    const { scene } = await loadGeometryGLB(packGlb(gltf, views));
    const { index } = scene.getObjectByName('Big').geometry;
    assert.ok(index.array instanceof Type, `${(size + 1) ** 2} vertices`);
    assert.deepEqual(Array.from(index.array), indices);
  }
});

test('8-bit colours stay normalized and gain alpha for alignment', async () => {
  const glb = createGlb();
  glb.addNode({ name: 'T', mesh: glb.addMesh({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2],
    colors: Uint8Array.of(255, 0, 0, 0, 255, 0, 0, 0, 255) }) });
  const { gltf, views } = glb.build();
  const { color } = (await loadGeometryGLB(packGlb(gltf, views))).scene.getObjectByName('T').geometry.attributes;
  assert.equal(color.normalized, true);
  assert.deepEqual([...color.array], [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
});

test('several primitives share one mesh with their own materials', async () => {
  const glb = createGlb(), { positions, indices } = grid(1);
  const a = glb.addMaterial({ name: 'A' }), b = glb.addMaterial({ name: 'B' });
  glb.addNode({ name: 'Pair', mesh: glb.addMesh({ name: 'Pair', primitives: [{ positions, indices, material: a }, { positions, indices, material: b }] }) });
  const { gltf, views } = glb.build();
  assert.deepEqual(gltf.meshes[0].primitives.map(p => p.material), [a, b]);
  const { scene } = await loadGeometryGLB(packGlb(gltf, views));
  assert.equal(scene.getObjectByName('Pair').children.length, 2);
});

test('invalid mesh data is rejected', () => {
  const add = mesh => () => createGlb().addMesh(mesh), positions = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  assert.throws(add({ positions, indices: [0, 1, 3] }), /index/i);
  assert.throws(add({ positions, indices: [0, 1] }), /triangle/i);
  assert.throws(add({ positions, indices: [] }), /triangle/i);
  assert.throws(add({ positions: [0, 0, NaN, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] }), /finite/i);
  assert.throws(add({ positions, normals: [0, 1, 0], indices: [0, 1, 2] }), /normals/i);
});

test('copied materials bring each texture once, including extension textures', () => {
  const image = Buffer.from('not really a png');
  const source = {
    materials: [
      { name: 'Unused' },
      { name: 'Road', pbrMetallicRoughness: { baseColorTexture: { index: 1, texCoord: 0 } } },
      { name: 'Paint', normalTexture: { index: 1 }, extensions: { KHR_materials_clearcoat: { clearcoatTexture: { index: 0 } } } },
    ],
    textures: [{ source: 1 }, { source: 0, sampler: 0 }], samplers: [{ magFilter: 9729 }],
    images: [{ bufferView: 0, mimeType: 'image/png', name: 'asphalt' }, { bufferView: 1, mimeType: 'image/png', name: 'coat' }],
    bufferViews: [{ byteLength: image.length }, { byteLength: 4 }], extensionsUsed: ['KHR_materials_clearcoat', 'KHR_unrelated'],
  };
  const before = JSON.stringify(source), glb = createGlb();
  const ids = glb.copyMaterials(source, [image, Buffer.from('coat')], ['Road', 'Paint']);
  assert.deepEqual(glb.copyMaterials(source, [image, Buffer.from('coat')], ['Road']).get('Road'), ids.get('Road'));
  assert.equal(JSON.stringify(source), before);
  const { gltf, views } = parseGlb(packGlb(...Object.values(glb.build())));
  assert.deepEqual(gltf.materials.map(m => m.name), ['Road', 'Paint']);
  assert.equal(gltf.textures.length, 2);
  assert.equal(gltf.images.length, 2);
  const [road, paint] = gltf.materials;
  const bytesOf = ref => views[gltf.images[gltf.textures[ref.index].source].bufferView].toString();
  assert.equal(bytesOf(road.pbrMetallicRoughness.baseColorTexture), 'not really a png');
  assert.equal(road.pbrMetallicRoughness.baseColorTexture.index, paint.normalTexture.index);
  assert.equal(bytesOf(paint.extensions.KHR_materials_clearcoat.clearcoatTexture), 'coat');
  assert.deepEqual(gltf.samplers, source.samplers);
  assert.deepEqual(gltf.extensionsUsed, ['KHR_materials_clearcoat']);
  assert.equal(gltf.buffers.length, 1, 'a file without geometry needs no compression fallback');
  assert.throws(() => glb.copyMaterials(source, [], ['Missing']), /Missing/);
});

test('a real course material keeps its texture bytes', async () => {
  const source = await readGlb('public/maps/genting/blender/course.glb'), glb = createGlb();
  glb.copyMaterials(source.gltf, source.views, ['Asphalt', 'Concrete']);
  const { gltf, views } = glb.build();
  assert.equal(gltf.materials.length, 2);
  assert.equal(gltf.images.length, 1);
  const original = source.gltf.images.find(i => i.name === 'Fine weathered asphalt');
  assert.deepEqual(views[gltf.images[0].bufferView], source.views[original.bufferView]);
});

test('locked borders survive simplification and unlocked ones do not', () => {
  const mesh = grid(24, (x, z) => Math.sin(x * 0.4) * Math.cos(z * 0.3) * 0.2);
  const locked = simplifyMesh(mesh, { ratio: 0.25, error: 0.1, lockBorder: true });
  const free = simplifyMesh(mesh, { ratio: 0.05, error: 0.1 });
  assert.ok(locked.indices.length < mesh.indices.length * 0.5);
  assert.deepEqual(border(locked), border({ positions: Float32Array.from(mesh.positions), indices: mesh.indices }));
  assert.notDeepEqual(border(free), border(locked));
});

test('simplified meshes drop unused vertices and keep attributes aligned', () => {
  const mesh = grid(16), low = simplifyMesh({ ...mesh, material: 3, name: 'Ground' }, { ratio: 0.1 });
  const count = low.positions.length / 3;
  assert.equal(new Set(low.indices).size, count);
  assert.ok(count < mesh.positions.length / 3);
  assert.equal(low.material, 3);
  assert.equal(low.name, 'Ground');
  for (let v = 0; v < count; v++) {
    near(low.uvs.slice(v * 2, v * 2 + 2), [low.positions[v * 3] / 16, low.positions[v * 3 + 2] / 16]);
    near(low.colors.slice(v * 3, v * 3 + 3), [low.positions[v * 3] / 16, low.positions[v * 3 + 2] / 16, 0.5]);
  }
  assert.equal(mesh.positions.length, 17 * 17 * 3, 'input is untouched');
});

test('simplifyIndices only selects existing vertices', () => {
  const { positions, indices } = grid(16);
  const low = simplifyIndices(indices, positions, { ratio: 0.2 });
  assert.ok(low.length > 0 && low.length < indices.length && low.length % 3 === 0);
  assert.ok(low.every(i => i < positions.length / 3));
});

test('leaf cards are thinned whole and enlarged about their centre', () => {
  const { positions, indices } = cards(40), original = positions.slice();
  assert.equal(isLeafCards(indices), true);
  assert.equal(isLeafCards(Uint32Array.from(grid(4).indices)), false);
  const thin = thinLeafCards(indices, positions);
  assert.equal(thin.indices.length, indices.length / 4);
  assert.deepEqual(positions, original, 'input is untouched');
  const card = thin.indices[0] / 4;
  near(thin.positions.slice(card * 12, card * 12 + 6), [card * 10 - 0.25, -0.25, 0, card * 10 + 1.25, -0.25, 0]);
  const half = simplifyMesh({ positions, indices }, { leafCards: true, keepEvery: 2, cardScale: 1 });
  assert.equal(half.positions.length, positions.length / 2);
  assert.ok([...points(half.positions)].every(p => points(original).has(p)));
});

test('simplifyPrimitive updates counts, bounds and buffers in place', () => {
  const glb = createGlb();
  glb.addMesh(cards(8));
  const { gltf, views } = glb.build(), [primitive] = gltf.meshes[0].primitives;
  simplifyPrimitive(gltf, views, primitive, { leafCards: true });
  const position = gltf.accessors[primitive.attributes.POSITION], values = readAccessor(gltf, views, primitive.attributes.POSITION);
  assert.equal(position.count, 8);
  assert.equal(values.length, 24);
  const xs = [...values].filter((_, i) => i % 3 === 0);
  assert.equal(position.min[0], Math.min(...xs));
  assert.equal(position.max[0], Math.max(...xs));
  assert.equal(readAccessor(gltf, views, primitive.indices).length, 12);
});

test('primitives that share data are simplified independently', () => {
  const shared = () => {
    const glb = createGlb(), mesh = cards(16);
    glb.addMesh(mesh); glb.addMesh({ ...mesh, positions: mesh.positions.map(v => v + 5) });
    const { gltf, views } = glb.build();
    const [a, b] = gltf.meshes.map(m => m.primitives[0]);
    b.indices = a.indices;
    return { gltf, views, a, b };
  };
  const options = { leafCards: true };
  const { gltf, views, a, b } = shared();
  for (const p of [a, b]) simplifyPrimitive(gltf, views, p, options);
  for (const p of [a, b]) {
    assert.equal(readAccessor(gltf, views, p.indices).length, 24);
    assert.equal(gltf.accessors[p.attributes.POSITION].count, 16);
  }
  const old = shared();
  for (const p of [old.a, old.b]) simplifyPrimitive(old.gltf, old.views, p, { ...options, overwriteShared: true });
  assert.equal(old.a.indices, old.b.indices);
  assert.equal(old.gltf.accessors[old.a.indices].count, 6, 'the shared indices were reduced twice');
});

test('simplifyPrimitive separates interleaved attributes', () => {
  const { positions, indices } = cards(8), data = new Float32Array(32 * 6);
  for (let v = 0; v < 32; v++) data.set([...positions.slice(v * 3, v * 3 + 3), v, v, v], v * 6);
  const glb = createGlb();
  glb.addMesh({ positions, normals: positions, indices });
  const { gltf, views } = glb.build(), [primitive] = gltf.meshes[0].primitives;
  const { POSITION, NORMAL } = primitive.attributes;
  gltf.accessors[NORMAL].bufferView = gltf.accessors[POSITION].bufferView;
  gltf.accessors[NORMAL].byteOffset = 12;
  views[gltf.accessors[POSITION].bufferView] = Buffer.from(data.buffer);
  gltf.bufferViews[gltf.accessors[POSITION].bufferView].byteStride = 24;
  simplifyPrimitive(gltf, views, primitive, { leafCards: true, cardScale: 1 });
  const p = readAccessor(gltf, views, primitive.attributes.POSITION), n = readAccessor(gltf, views, primitive.attributes.NORMAL);
  assert.equal(n.length, 24);
  for (let v = 0; v < 8; v++) assert.deepEqual([...p.slice(v * 3, v * 3 + 3)], [...positions.slice(n[v * 3] * 3, n[v * 3] * 3 + 3)]);
});

test('readAccessor unpacks interleaved vertices', () => {
  const data = Float32Array.of(1, 2, 3, 9, 4, 5, 6, 9);
  const gltf = { accessors: [{ bufferView: 0, componentType: 5126, count: 2, type: 'VEC3' }, { bufferView: 0, byteOffset: 12, componentType: 5126, count: 2, type: 'SCALAR' }],
    bufferViews: [{ byteStride: 16 }] };
  const views = [Buffer.from(data.buffer)];
  assert.deepEqual([...readAccessor(gltf, views, 0)], [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...readAccessor(gltf, views, 1)], [9, 9]);
});
