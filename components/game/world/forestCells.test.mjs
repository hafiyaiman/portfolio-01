import test from 'node:test';
import { outsideSideRoads } from '../environment/sideRoads.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { loadGeometryGLB } from '../../../scripts/load-gltf-geometry.mjs';
import { createCover, readCourse, readRoadside } from '../../../scripts/build-plants.mjs';
import { fitLoopTrees, FOOT_SEEN, inTheWay, readSite } from '../../../scripts/climb/site.mjs';
import { readClimbForest } from './climbForest.ts';
import { RAIL_OFFSET, roadFrame } from '../environment/track.ts';
import { PRESETS } from '../graphics/quality.ts';
import {
  binTrees, CLUMPS, crownRadius, fillInstances, ForestView, loopVariant, OPENINGS, plantKind, prepareTrees, readPlants, TREE_VARIANTS, treeDetail, TREES, treeTop, VEGETATION, VERGE, viewLimit,
} from './forestCells.ts';

const SCENERY = 'public/maps/genting/scenery/';
const forest = JSON.parse(fs.readFileSync('public/maps/genting/blender/forest.json', 'utf8'));
const readBytes = (name, other) => { const file = fs.readFileSync(other ?? SCENERY + name); return file.buffer.slice(file.byteOffset, file.byteOffset + file.length); };
const climb = readClimbForest(readBytes('climb-forest.bin', process.env.CLIMB_FOREST)), { moves } = climb;
const trees = prepareTrees(forest, moves);
const plants = readPlants(readBytes('plants.bin', process.env.LOOP_PLANTS));
const cells = binTrees([...trees, ...plants]);
const site = await readSite(), course = await readCourse(), roadside = readRoadside(site);
const { scene: models } = await loadGeometryGLB(fs.readFileSync(`${SCENERY}rainforest.glb`));
const VIEW = { potato: 250, low: 400, medium: 650, high: 1100, ultra: 1800 };
const place = (x, y, z) => [Math.fround(x), Math.fround(y), Math.fround(z)].join(':');
const places = (list, level) => list.flatMap(cell => cell.batches.flatMap(({ matrices }) =>
  Array.from({ length: matrices[level].length / 16 }, (_, i) => place(...matrices[level].slice(i * 16 + 12, i * 16 + 15)))));

test('binning keeps every plant exactly once', () => {
  assert.equal(forest.length, 24772);
  assert.deepEqual(places(cells, 'ultra').sort(), [...trees, ...plants].map(t => place(t[0], t[1], t[2])).sort());
});

test('tree ferns are an accent, not a plantation', () => {
  const low = [...trees, ...plants].filter(t => t[5] >= 4 && t[5] <= 7), ferns = low.filter(t => t[5] < 6).length / low.length;
  assert.ok(ferns > 0.1 && ferns < 0.3, `${(ferns * 100).toFixed(0)}% ferns`);
});

// Heights may change: the climb moves the ground under some of them.
test('forest.json trees keep their place and size; only a few leave, for a view, a wall, a building, the climb or a side road', () => {
  const source = new Map(forest.map(t => [place(t[0], 0, t[2]), t]));
  assert.ok(trees.length > forest.length * 0.9, `${trees.length} left`);
  for (const [x, , z, scale, yaw] of trees) assert.deepEqual(source.get(place(x, 0, z)).slice(3, 5), [scale, yaw]);
  const hidesCorner = (row, index) => {
    const [x, , z, scale] = row, land = site.heightAt(x, z);
    return [0, 1, 2, 3, 10, loopVariant(row, index, land)].some(v => site.hidesCorner(x, land - site.sink(x, z, v, scale), z, scale, v));
  };
  const kept = new Set(trees.map(t => place(t[0], 0, t[2])));
  for (const [index, [x, old, z, scale, , variant]] of forest.entries()) if (!kept.has(place(x, 0, z))) {
    const y = site.heightAt(x, z);
    assert.ok(Number.isFinite(viewLimit(x, y, z)) || Number.isFinite(viewLimit(x, old, z)) || Number.isFinite(viewLimit(x, y - site.sink(x, z, loopVariant([x, old, z, scale, 0, variant], index, y), scale), z)) || roadside.slopeAt(x, z) || course.nearBuilding(x, z, 0)
      || inTheWay(site, x, z, crownRadius(variant) * scale, y + treeTop(variant) * scale, y) || course.roadDistance(x, z) < 40 && hidesCorner([x, old, z, scale, 0, variant], index) || outsideSideRoads(x, z) < 14 || course.isOpen(x, z, y), `tree at ${x}, ${old}, ${z}`);
  }
  const conifers = trees.filter(t => t[5] === 10);
  assert.ok(conifers.length > 200 && conifers.every(t => t[1] > 250), `${conifers.length} conifers`);
  const emergents = trees.filter(t => t[5] === 1).length / trees.filter(t => TREES.includes(t[5])).length;
  assert.ok(emergents > 0.04 && emergents < 0.15, `${emergents} emergents`);
});

test('plants keep off the road, out of buildings, walls and signs, and stand on the ground', () => {
  for (const [x, y, z, scale, , variant] of plants) {
    const kind = plantKind(variant), radius = crownRadius(variant) * scale, label = `${kind} at ${x.toFixed(1)}, ${z.toFixed(1)}`;
    const distance = course.roadDistance(x, z, 60);
    assert.ok(distance >= RAIL_OFFSET + (kind === 'clump' ? 8 : kind === 'tree' ? 5 : 0.85), `${label} is ${distance} m from the road`);
    assert.ok(distance - radius > RAIL_OFFSET, `${label} reaches over the barrier`);
    assert.ok(!course.nearBuilding(x, z, kind === 'clump' ? radius * 0.8 : 0.5), `${label} is in a building`);
    assert.ok(!roadside.furniture(x, z, kind === 'verge' ? 1.5 : radius), `${label} hides a sign or lamp`);
    const slope = distance < 60 ? roadside.slopeAt(x, z) : null;
    assert.ok(!slope || slope.behind > (kind === 'clump' ? 0 : 1.9), `${label} grows through a wall`);
    const ground = slope ? Math.max(site.heightAt(x, z), slope.top) : kind === 'clump' || kind === 'tree' ? site.heightAt(x, z) : site.footing(x, z);
    // Clumps stand deeper on slopes and in views, but most of the crown stays above ground.
    const sunk = kind === 'clump' ? treeTop(variant) * scale * 0.7 : 0.2 + site.sink(x, z, variant, scale);
    assert.ok(y <= ground + 0.01 && y >= ground - sunk, `${label} floats or is buried: ${y} on ${ground}`);
  }
});

test('loop trees stand on the ground the climb reshaped, and the shipped changes are up to date', async () => {
  let moved = 0;
  for (const [x, y, z, scale, , variant] of trees) {
    // Near a road the trunk stands as deep as the slope asks for.
    const seen = Math.min(site.climbDistance(x, z), site.loopDistance(x, z)) < FOOT_SEEN, off = y - site.heightAt(x, z) + (seen ? site.sink(x, z, variant, scale) : 0);
    assert.ok(Math.abs(off) < 0.06, `tree at ${x}, ${z} is ${off} m off the ground`);
    if (site.climbDistance(x, z) < 600) moved++;
  }
  assert.ok(moved > 1000, `${moved} trees near the climb`);
  assert.deepEqual([...moves], (await fitLoopTrees(site)).moves);
});

test('no original tree grows through a wall or a building', () => {
  for (const [x, , z, , , variant] of trees) {
    const slope = course.roadDistance(x, z, 60) < 60 ? roadside.slopeAt(x, z) : null;
    assert.ok(!slope || slope.behind > 0 && slope.top - site.heightAt(x, z) < 1, `${variant} at ${x.toFixed(1)}, ${z.toFixed(1)} grows through a wall`);
    assert.ok(!course.nearBuilding(x, z, 0), `${variant} at ${x.toFixed(1)}, ${z.toFixed(1)} is in a building`);
  }
});

test('the canopy covers at least 70% of the ground 25-150 m from the road, outside buildings', () => {
  const cover = createCover(course.bounds);
  // Beside the climb the loop leaves the ground to the climb's own plants.
  for (const [x, , z, scale, , variant] of [...trees, ...plants, ...climb.tiles.flatMap(climb.plantsOf)]) if (TREES.includes(variant) || CLUMPS.includes(variant)) cover.add(x, z, crownRadius(variant) * scale);
  let all = 0, hidden = 0;
  for (let x = -480; x < 1790; x += 7) for (let z = -230; z < 1960; z += 7) {
    const distance = course.roadDistance(x, z, 160);
    if (distance < 25 || distance > 150 || course.nearBuilding(x, z, 1)) continue;
    all++;
    hidden += cover.share(x, z, 1.2);
  }
  assert.ok(hidden / all >= 0.7, `${(hidden / all * 100).toFixed(1)}% of ${all} spots`);
  console.log(`Canopy cover: ${(hidden / all * 100).toFixed(1)}%`);
});

test('crown radii used for the cover are no wider than the models', () => {
  for (const variant of [...TREES, ...CLUMPS]) {
    const mesh = models.getObjectByName(`Far_${variant}`);
    const { position } = mesh.geometry.attributes;
    let reach = 0;
    for (let i = 0; i < position.count; i++) reach = Math.max(reach, Math.hypot(position.getX(i), position.getZ(i)));
    assert.ok(crownRadius(variant) <= reach * 1.02, `variant ${variant}: ${crownRadius(variant)} against ${reach}`);
  }
});

test('views into the valley stay open: no plant rises above the eye line in front of an opening', () => {
  for (const [x, y, z, scale, , variant] of [...trees, ...plants]) {
    if (variant === VERGE) continue;
    const ground = plantKind(variant) === 'undergrowth' ? y + Math.max(0.1, site.sink(x, z, variant, scale)) : site.heightAt(x, z);
    assert.ok(y + treeTop(variant) * scale <= viewLimit(x, ground, z) + 0.2, `plant at ${x}, ${z}`);
  }
  const distances = OPENINGS.map(([d]) => d);
  assert.deepEqual(distances, distances.toSorted((a, b) => a - b));
  for (let i = 1; i < distances.length; i++) assert.ok(distances[i] - distances[i - 1] <= 1200);
});

const BUDGETS = { potato: [0.13e6, 20], low: [0.35e6, 28], medium: [0.85e6, 40], high: [1.9e6, 50], ultra: [3.25e6, 55] };
test('the forest stays inside its triangle and draw call budget all round the lap', () => {
  const triangles = Object.fromEntries(['near', 'mid', 'far'].map(detail => [detail, Array.from({ length: TREE_VARIANTS }, (_, variant) =>
    (models.getObjectByName(`${detail[0].toUpperCase()}${detail.slice(1)}_${variant}`)?.geometry.index.count ?? 0) / 3)]));
  const buffers = Array(TREE_VARIANTS).fill(null).map(() => new Float32Array((trees.length + plants.length) * 16)), counts = Array(TREE_VARIANTS).fill(0);
  for (const [level, [maxTriangles, maxDraws]] of Object.entries(BUDGETS)) {
    const view = new ForestView(cells), { shadows, reflections } = PRESETS[level];
    const shadowPass = shadows === 'high' || shadows === 'ultra';
    let worst = 0, most = 0;
    for (let stop = 0; stop < 40; stop++) for (const way of [1, -1]) {
      const { point, tangent } = roadFrame(stop / 40), camera = new PerspectiveCamera(58, 16 / 9, 0.1, VIEW[level] + 100);
      camera.position.copy(point).addScaledVector(tangent, -8 * way).add(new Vector3(0, 3.5, 0));
      camera.lookAt(point.x, point.y + 1, point.z);
      view.update(camera, level, VIEW[level]);
      let sum = 0, draws = 0;
      const pass = (details, detail, times) => {
        fillInstances(cells, details, detail, level, buffers, counts);
        counts.forEach((count, variant) => {
          if (!count || !triangles[detail][variant]) return;
          const passes = plantKind(variant) === 'verge' ? 1 : times;
          sum += count * triangles[detail][variant] * passes;
          draws += passes;
        });
      };
      pass(view.details, 'near', shadowPass ? 2 : 1);
      pass(view.details, 'mid', 1);
      pass(view.details, 'far', 1);
      if (reflections !== 'static') pass(view.reflected, 'far', 1);
      worst = Math.max(worst, sum);
      most = Math.max(most, draws);
    }
    console.log(`${level}: ${(worst / 1e6).toFixed(2)} M triangles, ${most} draws`);
    assert.ok(worst <= maxTriangles * 0.95 && most <= maxDraws * 0.95, `${level}: ${worst} triangles, ${most} draws`);
  }
});

test('a cell stores each tree with its variant, turn and size, inside the cell bounds', () => {
  const tree = [100, 20, -30, 1.5, 0.7, 2];
  const [cell, ...others] = binTrees([tree]);
  assert.equal(others.length, 0);
  assert.equal(cell.batches.length, 1);
  assert.equal(cell.batches[0].variant, 2);
  const expected = new Matrix4().compose(new Vector3(100, 20, -30), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7), new Vector3(1.5, 1.5, 1.5));
  cell.batches[0].matrices.ultra.forEach((v, i) => assert.ok(Math.abs(v - expected.elements[i]) < 1e-5));
  assert.ok(cell.bounds.containsPoint(new Vector3(100, 20, -30)));
  assert.ok(cell.bounds.containsPoint(new Vector3(100, 37, -30)), 'the crown is inside too');
});

test('trees stay within the cell size', () => {
  for (const cell of cells) for (const { matrices: { ultra: m } } of cell.batches) {
    assert.equal(Math.floor(m[12] / 48), Math.floor(m[m.length - 4] / 48));
    assert.equal(Math.floor(m[14] / 48), Math.floor(m[m.length - 2] / 48));
  }
});

test('detail follows the table and stops at the view distance', () => {
  for (const [level, { near, mid }] of Object.entries(VEGETATION)) {
    const view = VIEW[level];
    if (near) assert.equal(treeDetail(0, level, view), 'near');
    if (near) assert.equal(treeDetail(near - 0.1, level, view), 'near');
    if (mid) assert.equal(treeDetail(near, level, view), 'mid');
    if (mid) assert.equal(treeDetail(mid - 0.1, level, view), 'mid');
    assert.equal(treeDetail(mid, level, view), 'far');
    assert.equal(treeDetail(view, level, view), 'far');
    assert.equal(treeDetail(view + 0.1, level, view), null);
  }
  assert.equal(treeDetail(300, 'ultra', 250), null, 'a custom view distance wins');
});

test('clumps, undergrowth and verge plants follow their own rules', () => {
  assert.equal(treeDetail(5, 'ultra', 1800, 'clump'), 'mid', 'clumps have no near model');
  assert.equal(treeDetail(1700, 'ultra', 1800, 'clump'), 'far');
  for (const [level, { mid, undergrowth, verge }] of Object.entries(VEGETATION)) {
    assert.ok(verge <= mid, `${level}: verge plants have no far model`);
    assert.ok(treeDetail(undergrowth, level, 1800, 'undergrowth'));
    assert.equal(treeDetail(undergrowth + 1, level, 1800, 'undergrowth'), null);
    assert.equal(treeDetail(verge + 1, level, 1800, 'verge'), null);
  }
});

test('a lower level keeps a steady subset of the trees and every clump', () => {
  const list = binTrees(trees), kept = places(list, 'potato'), low = new Set(places(list, 'low'));
  for (const [kind, least] of [['tree', 'density'], ['undergrowth', 'bushes']]) for (const level of ['potato', 'low', 'medium', 'high', 'ultra']) {
    const some = trees.filter(t => plantKind(t[5]) === kind), share = places(binTrees(some), level).length / some.length;
    assert.ok(Math.abs(share - VEGETATION[level][least]) < 0.03, `${level}: ${share} of ${kind} kept`);
  }
  assert.deepEqual(places(binTrees(trees), 'potato'), kept);
  assert.ok(kept.every(p => low.has(p)), 'raising the level only adds trees');
  const stems = trees.filter(t => plantKind(t[5]) === 'tree');
  assert.equal(places(binTrees(stems), 'medium').length, stems.length);
  assert.equal(places(list, 'ultra').length, trees.length);
  const clumps = binTrees(plants.filter(p => plantKind(p[5]) === 'clump'));
  assert.equal(places(clumps, 'potato').length, places(clumps, 'ultra').length);
});

const row = [[0, 0, -20], [0, 0, 20], [0, 0, -500], [0, 0, 500], [0, 0, -900]].map(p => [...p, 1, 0, 0]);
const lookNorth = () => {
  const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 2000);
  camera.position.set(0, 3, 0);
  camera.updateMatrixWorld(true);
  return camera;
};
const shown = (list, view) => list.flatMap((cell, i) => view.details[i] ? [`${cell.batches[0].matrices.ultra[14]} ${view.details[i]}`] : []).sort();

test('cells ahead are drawn, nearby cells always are, distant ones behind are not', () => {
  const list = binTrees(row), view = new ForestView(list);
  view.update(lookNorth(), 'medium', 650);
  assert.deepEqual(shown(list, view), ['-20 mid', '-500 far', '20 mid']);
});

test('only levels of detail that changed need new instance data', () => {
  const list = binTrees(row), view = new ForestView(list), camera = lookNorth();
  assert.deepEqual(view.update(camera, 'medium', 650), { near: true, mid: true, far: true, reflected: true });
  assert.deepEqual(view.update(camera, 'medium', 650), { near: false, mid: false, far: false, reflected: false });
  assert.deepEqual(view.update(camera, 'medium', 1100), { near: false, mid: false, far: true, reflected: false });
  camera.position.x = 2.5;
  assert.deepEqual(view.update(camera, 'medium', 1100), { near: false, mid: false, far: false, reflected: false });
  assert.deepEqual(view.update(camera, 'high', 1100), { near: true, mid: true, far: true, reflected: true }, 'density may differ');
  camera.rotation.y = Math.PI;
  assert.deepEqual(view.update(camera, 'high', 1100), { near: false, mid: false, far: true, reflected: false });
  assert.deepEqual(shown(list, view), ['-20 near', '20 near', '500 far']);
});

test('instance buffers receive exactly the visible trees of one detail', () => {
  const list = binTrees(row), view = new ForestView(list);
  view.update(lookNorth(), 'medium', 1100);
  const buffers = Array.from({ length: TREE_VARIANTS }, () => new Float32Array(row.length * 16)), counts = Array(TREE_VARIANTS).fill(9);
  fillInstances(list, view.details, 'far', 'medium', buffers, counts);
  assert.deepEqual(counts, [2, ...Array(TREE_VARIANTS - 1).fill(0)]);
  assert.deepEqual([buffers[0][14], buffers[0][30]].sort(), [-500, -900]);
});

test('a small move or turn keeps the last choice, but slow driving still updates', () => {
  const list = binTrees(row), view = new ForestView(list), camera = lookNorth();
  view.update(camera, 'medium', 1100);
  camera.rotation.y = 0.01;
  assert.equal(view.update(camera, 'medium', 1100).far, false);
  camera.rotation.y = 0;
  for (let i = 0; i < 1200; i++) {
    camera.position.z -= 0.5;
    view.update(camera, 'medium', 1100);
  }
  assert.deepEqual(shown(list, view), ['-900 far'], 'the tree at -500 is now 97 m behind');
});

test('every plant model exists, and cell bounds cover it', () => {
  for (let variant = 0; variant < TREE_VARIANTS; variant++) {
    const [{ bounds, kind }] = binTrees([[0, 0, 0, 1, 0, variant]]);
    for (const detail of ['Near', 'Mid', 'Far']) {
      const mesh = models.getObjectByName(`${detail}_${variant}`);
      if (!mesh) {
        assert.ok(kind === 'clump' && detail === 'Near' || kind === 'verge' && detail === 'Far', `${detail}_${variant} is missing`);
        continue;
      }
      const { position } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        // Trees turn about their trunk, so only the distance from it matters.
        assert.ok(Math.hypot(position.getX(i), position.getZ(i)) <= bounds.max.x, `${mesh.name} is too wide`);
        assert.ok(position.getY(i) >= bounds.min.y && position.getY(i) <= bounds.max.y, `${mesh.name} is too tall`);
      }
    }
  }
});

test('reflections use every tree cell around the camera, whichever way it looks, and nothing far away', () => {
  const near = (x, z) => [x, 0, z, 1, 0, 0];
  const list = binTrees([near(40, 0), near(-40, 0), near(400, 0)]);
  const view = new ForestView(list);
  const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 750);
  camera.lookAt(new Vector3(1, 0, 0));
  assert.equal(view.update(camera, 'high', 1100).reflected, true);
  assert.deepEqual(view.reflected, ['far', 'far', null]);
  assert.equal(view.update(camera, 'high', 1100).reflected, false, 'an unchanged view needs no upload');
  camera.position.set(400, 0, 0);
  assert.equal(view.update(camera, 'high', 1100).reflected, true);
  assert.deepEqual(view.reflected, [null, null, 'far']);
  const small = binTrees([[5, 0, 0, 1, 0, 6], [5, 0, 0, 1, 0, VERGE]]), smallView = new ForestView(small);
  smallView.update(camera, 'high', 1100);
  assert.deepEqual(smallView.reflected, [null, null], 'small plants are not reflected');
});
