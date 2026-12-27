// Converts a car model into public/models/<car>-{full,medium,low}.glb. What differs from car to car is in scripts/cars/<car>.mjs.
// Only the outside is used: no cabin, no textures. The original files stay out of this repository.
// Run: node --experimental-strip-types scripts/build-cars.mjs <car> <car.kn5> [--out=folder] [level ...]
import fs from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BoxGeometry } from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CARS } from '../components/game/garage/cars.ts';
import { createGlb, writeGlb } from './lib/glb.mjs';
import { readKn5 } from './cars/kn5.mjs';
import { visible } from './cars/visible.mjs';

const MATERIALS = {
  paint: { name: 'paint', color: [0.497, 0.571, 0.617], metal: 0.55, rough: 0.25, coat: true },
  gloss: { name: 'gloss black', color: [0.008, 0.009, 0.011], metal: 0.3, rough: 0.16 },
  trim: { name: 'black trim', color: [0.012, 0.013, 0.015], metal: 0, rough: 0.6 },
  chrome: { name: 'chrome', color: [0.62, 0.63, 0.65], metal: 0.95, rough: 0.16 },
  red: { name: 'red', color: [0.32, 0.006, 0.008], metal: 0.1, rough: 0.18 },
  white: { name: 'plate letters', color: [0.8, 0.8, 0.8], metal: 0, rough: 0.5 },
  // Nothing is modelled behind the windows, so they are not see-through.
  glass: { name: 'dark glass', color: [0.006, 0.008, 0.01], metal: 0.4, rough: 0.06 },
  lens: { name: 'lamp covers', color: [0.75, 0.8, 0.85, 0.13], metal: 0.1, rough: 0.05 },
  alloy: { name: 'alloy', color: [0.5, 0.51, 0.53], metal: 0.9, rough: 0.24 },
  disc: { name: 'brake disc', color: [0.24, 0.24, 0.25], metal: 0.85, rough: 0.4 },
  rubber: { name: 'tire', color: [0.006, 0.0065, 0.008], metal: 0, rough: 0.95 },
  head: { name: 'headlights', color: [1, 1, 1], metal: 0, rough: 0.1, light: [0.9, 0.95, 1], role: 'head' },
  tail: { name: 'tail lights', color: [0.16, 0.005, 0.006], metal: 0, rough: 0.4, light: [1, 0.003, 0.0024], role: 'tail' },
  reverse: { name: 'reverse lights', color: [0.66, 0.75, 0.81], metal: 0, rough: 0.4, light: [0.79, 0.89, 1], role: 'reverse' },
};
// Surface error in metres, and the error that a normal pointing the wrong way counts for. Ripples show most in
// the paint, where a small "bend" makes the car look dented, and least in the black trim. "curves" is the number of steps in a bend of a plate letter.
const LEVELS = {
  full: { error: 0.0004, wheelError: 0.0005, bend: 0.01, curves: 3, kinds: { paint: { error: 0.00012, bend: 0.045 }, glass: { error: 0.0003, bend: 0.03 } } },
  medium: { error: 0.0016, wheelError: 0.0022, bend: 0.005, curves: 2, kinds: { paint: { error: 0.0008, bend: 0.6 }, trim: { error: 0.0025, bend: 0.002 } } },
  low: { error: 0.008, wheelError: 0.009, bend: 0.0008, curves: 1, kinds: { paint: { error: 0.0025, bend: 0.8 }, gloss: { error: 0.003, bend: 0.2 }, trim: { error: 0.013, bend: 0.0002 } } },
};
// Each material of a wheel is drawn four times, so simpler cars share them.
const SHARED = { full: {}, medium: { disc: 'gloss' }, low: { disc: 'gloss', rubber: 'gloss' } };

const define = ({ name: what, color, metal, rough, light, coat }) => ({
  name: `${id === 's70' ? 'S70' : CARS[id].name} ${what}`, doubleSided: true, ...(color.length === 4 && { alphaMode: 'BLEND' }), ...(light && { emissiveFactor: light }),
  pbrMetallicRoughness: { baseColorFactor: color.length === 4 ? color : [...color, 1], metallicFactor: metal, roughnessFactor: rough },
  ...(coat && { extensions: { KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatRoughnessFactor: 0.08 } } }),
});

const boxOf = positions => {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => { low[i % 3] = Math.min(low[i % 3], v); high[i % 3] = Math.max(high[i % 3], v); });
  return { low, high, middle: low.map((v, i) => (v + high[i]) / 2) };
};

/** One mesh from many. Corners at one place that face nearly the same way become one vertex: any seam left there would show as a ripple. */
function join(meshes) {
  const spots = new Map(), positions = [], sums = [], indices = [];
  for (const mesh of meshes) {
    const known = new Map();
    for (const v of mesh.indices) {
      if (!known.has(v)) {
        const p = mesh.positions.subarray(v * 3, v * 3 + 3), n = mesh.normals.subarray(v * 3, v * 3 + 3), key = p.map(x => Math.round(x * 1e4)).join();
        const here = spots.get(key) ?? [];
        if (!here.length) spots.set(key, here);
        let vertex = here.find(({ first }) => first[0] * n[0] + first[1] * n[1] + first[2] * n[2] > 0.94)?.vertex;
        if (vertex === undefined) {
          vertex = positions.length / 3;
          here.push({ first: n, vertex });
          positions.push(...p);
          sums.push(0, 0, 0);
        }
        for (let d = 0; d < 3; d++) sums[vertex * 3 + d] += n[d];
        known.set(v, vertex);
      }
      indices.push(known.get(v));
    }
  }
  const whole = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    if (a !== b && b !== c && c !== a) whole.push(a, b, c);
  }
  for (let v = 0; v < sums.length; v += 3) {
    const length = Math.hypot(sums[v], sums[v + 1], sums[v + 2]) || 1;
    for (let d = 0; d < 3; d++) sums[v + d] /= length;
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(sums), indices: Uint32Array.from(whole) };
}

function simplified(mesh, error, bend) {
  const { positions, normals } = mesh, weight = bend / MeshoptSimplifier.getScale(positions, 3);
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(mesh.indices, positions, 3, normals, 3, [weight, weight, weight], null, 3, error, ['ErrorAbsolute', 'Prune']);
  const [remap, count] = MeshoptSimplifier.compactMesh(indices), pick = source => {
    const result = new Float32Array(count * 3);
    for (let v = 0; v < remap.length; v++) if (remap[v] < count) result.set(source.subarray(v * 3, v * 3 + 3), remap[v] * 3);
    return result;
  };
  return { positions: pick(positions), normals: pick(normals), indices };
}

const fromGeometry = geometry => {
  const g = geometry.clone();
  g.deleteAttribute('uv');
  const merged = mergeVertices(g, 1e-5);
  return { positions: Float32Array.from(merged.attributes.position.array), normals: Float32Array.from(merged.attributes.normal.array), indices: Uint32Array.from(merged.index.array) };
};

const args = process.argv.slice(2), out = args.find(arg => arg.startsWith('--out='))?.slice(6) ?? 'public/models';
const [id, source, ...wanted] = args.filter(arg => !arg.startsWith('--'));
if (!CARS[id] || !source) throw new Error('Give a car of garage/cars.ts and the path of its model.');
const { default: facts } = await import(`./cars/${id}.mjs`), { spec } = CARS[id], front = spec.wheelbase * (1 - spec.frontWeight);
// Some originals keep parts of two kinds in one mesh; "split" gives a mesh for each.
const all = (await readKn5(source)).flatMap(mesh => facts.split?.(mesh) ?? [mesh]), wheelOf = corner => all.filter(mesh => mesh.path.includes(`/WHEEL_${corner}/`));
const tire = corner => boxOf(wheelOf(corner).find(mesh => mesh.material === facts.tire).positions);
const fore = tire('LF'), aft = tire('LR'), radius = (fore.high[1] - fore.low[1]) / 2;
const shell = boxOf(all.filter(facts.shell).flatMap(mesh => [...mesh.positions]));
// The originals are not quite the published size.
const across = facts.width / (shell.high[0] - shell.low[0]), along = spec.wheelbase / (fore.middle[2] - aft.middle[2]), tall = facts.tall ?? across;
console.log(`scale: ${across.toFixed(4)} across, ${along.toFixed(4)} along, ${tall.toFixed(4)} up; wheel radius ${radius.toFixed(4)}`);

const place = (mesh, point, stretch) => {
  const positions = Float32Array.from(mesh.positions), normals = Float32Array.from(mesh.normals);
  for (let v = 0; v < positions.length; v += 3) {
    positions.set(point(positions[v], positions[v + 1], positions[v + 2]), v);
    const n = stretch.map((s, d) => normals[v + d] / s), length = Math.hypot(...n) || 1;
    normals.set(n.map(value => value / length), v);
  }
  return { ...mesh, positions, normals };
};
const onCar = (x, y, z) => [(x - shell.middle[0]) * across, (y - fore.middle[1]) * tall + spec.radius, (z - fore.middle[2]) * along + front];
const starts = (list, mesh) => list.find(name => mesh.name.startsWith(name));
const kindOf = (mesh, kinds = facts.kinds) => starts(facts.leftOut, mesh) ? undefined : facts.lamps[starts(Object.keys(facts.lamps), mesh)] ?? kinds[mesh.material];
const seenOnly = meshes => {
  const seen = visible(meshes.map(mesh => ({ ...mesh, clear: mesh.kind === 'lens' })));
  return meshes.map((mesh, i) => ({ ...mesh, indices: mesh.indices.filter((_, corner) => seen[i][Math.floor(corner / 3)]) })).filter(mesh => mesh.indices.length);
};
const triangles = meshes => meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);

const body = all.filter(mesh => !mesh.path.includes('/WHEEL_')).map(mesh => ({ ...mesh, kind: kindOf(mesh) })).filter(mesh => mesh.kind)
  .map(mesh => place(mesh, onCar, [across, tall, along]));
const outside = seenOnly(body);

console.log(`body: ${triangles(body)} triangles, ${triangles(outside)} of them seen`);
const round = spec.radius / radius, wide = facts.tireWidth / (fore.high[0] - fore.low[0]);
const wheel = seenOnly(wheelOf('LF').map(mesh => ({ ...mesh, kind: kindOf(mesh, facts.wheelKinds) })).filter(mesh => mesh.kind)
  .map(mesh => place(mesh, (x, y, z) => [(x - fore.middle[0]) * wide, (y - fore.middle[1]) * round, (z - fore.middle[2]) * round], [wide, round, round])));
console.log(`wheel: ${triangles(wheel)} triangles`);

// Number plates of our own, where the original has its plates.
const font = new FontLoader().parse(JSON.parse(await fs.readFile(new URL('../node_modules/three/examples/fonts/helvetiker_bold.typeface.json', import.meta.url), 'utf8')));
const original = all.filter(facts.plate).flatMap(mesh => [...place(mesh, onCar, [across, tall, along]).positions]);
const plates = [true, false].map(nose => {
  const points = [];
  for (let v = 0; v < original.length; v += 3) if (original[v + 2] > 0 === nose) points.push(...original.slice(v, v + 3));
  const { low, high, middle } = boxOf(points), [width, height, deep] = high.map((v, i) => v - low[i]), lean = -Math.atan2(Math.max(0, deep - 0.012), height);
  return { width, height, put: geometry => fromGeometry(geometry.rotateX(lean).rotateY(nose ? 0 : Math.PI).translate(...middle)) };
});
const platesFor = curveSegments => plates.flatMap(({ width, height, put }) => [
  { kind: 'gloss', ...put(new BoxGeometry(width, height, 0.01)) },
  { kind: 'white', ...put(new TextGeometry(facts.letters, { font, size: 0.066, depth: 0.004, curveSegments, bevelEnabled: false }).center().translate(0, 0, 0.007)) },
]);

for (const [level, usual] of Object.entries(LEVELS)) {
  const { error, wheelError, bend, curves, kinds: special } = { ...usual, ...facts.levels?.[level], kinds: { ...usual.kinds, ...facts.levels?.[level]?.kinds } };
  if (wanted.length && !wanted.includes(level)) continue;
  const glb = createGlb(), used = new Map(), totals = {};
  const car = glb.addNode({ name: id.toUpperCase(), extras: { source: 'scripts/build-cars.mjs' } });
  for (const [part, meshes, most, share] of [['Body', [...outside, ...platesFor(curves)], error, {}], ['Wheel', wheel, wheelError, SHARED[level]]]) {
    const parent = glb.addNode({ name: part, parent: car }), kinds = new Map();
    for (const mesh of meshes) {
      const kind = share[mesh.kind] ?? mesh.kind;
      kinds.set(kind, [...(kinds.get(kind) ?? []), mesh]);
    }
    for (const [kind, list] of kinds) {
      const own = part === 'Body' && special[kind], mesh = simplified(join(list), own?.error ?? most, own?.bend ?? bend), { role } = MATERIALS[kind], name = `${part} ${kind}`;
      if (!mesh.indices.length) continue;
      if (!used.has(kind)) used.set(kind, glb.addMaterial(define({ ...MATERIALS[kind], ...facts.materials?.[kind] })));
      glb.addNode({ name, parent, extras: { kind, ...(role && { role }) }, mesh: glb.addMesh({ ...mesh, name, material: used.get(kind) }) });
      totals[name] = mesh.indices.length / 3;
    }
  }
  const { gltf, views } = glb.build();
  gltf.extensionsUsed = [...new Set([...(gltf.extensionsUsed ?? []), 'KHR_materials_clearcoat'])];
  const size = await writeGlb(`${out}/${id}-${level}.glb`, gltf, views);
  const sum = name => Object.entries(totals).reduce((n, [key, count]) => n + (key.startsWith(name) ? count : 0), 0);
  console.log(`${id}-${level}.glb: ${(size / 1024).toFixed(0)} KiB, ${sum('Body')} + 4 x ${sum('Wheel')} = ${sum('Body') + 4 * sum('Wheel')} triangles`, JSON.stringify(totals));
}
