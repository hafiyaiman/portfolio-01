// Converts an Assetto Corsa model of the Proton S70 into public/models/s70-{full,medium,low}.glb.
// Only the outside is used: no cabin, no textures. The original file stays out of this repository; see public/models/CREDITS.md.
// Run: node --experimental-strip-types scripts/build-s70.mjs <car.kn5> [level ...]
import fs from 'node:fs/promises';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BoxGeometry } from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { S70_SETUPS } from '../components/game/physics/s70Physics.ts';
import { createGlb, writeGlb } from './lib/glb.mjs';
import { readKn5 } from './s70/kn5.mjs';
import { visible } from './s70/visible.mjs';

const MATERIALS = {
  paint: { name: 'S70 paint', color: [0.497, 0.571, 0.617], metal: 0.55, rough: 0.25, coat: true },
  gloss: { name: 'S70 gloss black', color: [0.008, 0.009, 0.011], metal: 0.3, rough: 0.16 },
  trim: { name: 'S70 black trim', color: [0.012, 0.013, 0.015], metal: 0, rough: 0.6 },
  chrome: { name: 'S70 chrome', color: [0.62, 0.63, 0.65], metal: 0.95, rough: 0.16 },
  red: { name: 'S70 red', color: [0.32, 0.006, 0.008], metal: 0.1, rough: 0.18 },
  white: { name: 'S70 plate letters', color: [0.8, 0.8, 0.8], metal: 0, rough: 0.5 },
  // Nothing is modelled behind the windows, so they are not see-through.
  glass: { name: 'S70 dark glass', color: [0.006, 0.008, 0.01], metal: 0.4, rough: 0.06 },
  lens: { name: 'S70 lamp covers', color: [0.75, 0.8, 0.85, 0.13], metal: 0.1, rough: 0.05 },
  alloy: { name: 'S70 alloy', color: [0.5, 0.51, 0.53], metal: 0.9, rough: 0.24 },
  disc: { name: 'S70 brake disc', color: [0.24, 0.24, 0.25], metal: 0.85, rough: 0.4 },
  rubber: { name: 'S70 tire', color: [0.006, 0.0065, 0.008], metal: 0, rough: 0.95 },
  head: { name: 'S70 headlights', color: [1, 1, 1], metal: 0, rough: 0.1, light: [0.9, 0.95, 1], role: 'head' },
  tail: { name: 'S70 tail lights', color: [0.16, 0.005, 0.006], metal: 0, rough: 0.4, light: [1, 0.003, 0.0024], role: 'tail' },
  reverse: { name: 'S70 reverse lights', color: [0.66, 0.75, 0.81], metal: 0, rough: 0.4, light: [0.79, 0.89, 1], role: 'reverse' },
};
/** Our material for each of the original's on the outside. Anything else belongs to the cabin and is left out. */
const KINDS = {
  '00 - BODY': 'paint', '00 - PLASTIC BLACK': 'trim', '00 - BLACK GLOSSY': 'gloss', '00 - CHROME': 'chrome', '00 - CHROMElight': 'chrome',
  '00 - CHROMElightred': 'red', reflektor: 'red', DARKGLASS: 'glass', ext_glass: 'glass', WINDOWS_TINT: 'glass', '00 - CLEAR GLASS': 'lens',
  blackbg: 'trim', bawah: 'trim', 'inner ao': 'trim', lightplastichousing: 'trim', lampureflektor: 'chrome', intercooler: 'trim', ekzos: 'chrome',
  mirror1: 'chrome', brakepad: 'red', CAR_BrakeDisk: 'disc', rimchrome: 'alloy', rimglossy: 'gloss', CAR_TYRE: 'rubber',
};
const LAMPS = { 'mesh_7_4.': 'head', 'mesh_11_18.': 'head', 'mesh_18_43.nr_mesh_18_43.nr.002': 'head', 'mesh_18_43.nr_mesh_18_43.nr.003': 'head', 'mesh_9_16.': 'tail', 'mesh_7_7.': 'tail', 'mesh_7_6.': 'reverse' };
// Lettering inside the lamps, too fine to see, and the light behind the rear window.
const LEFT_OUT = ['fazt2ds.proton.s70.001', 'fazt2ds.proton.s70.005', 'mesh_9_14.'];

// Surface error in metres, and the error that a normal pointing the wrong way counts for. Ripples show most in
// the paint and least in the black trim. "curves" is the number of steps in a bend of a plate letter.
const LEVELS = {
  full: { error: 0.0004, wheelError: 0.0005, bend: 0.01, curves: 3, kinds: { paint: { error: 0.00012, bend: 0.045 }, glass: { error: 0.0003, bend: 0.03 } } },
  medium: { error: 0.0016, wheelError: 0.0022, bend: 0.005, curves: 2, kinds: { paint: { error: 0.00035, bend: 0.045 }, trim: { error: 0.0025, bend: 0.002 } } },
  low: { error: 0.008, wheelError: 0.009, bend: 0.0008, curves: 1, kinds: { paint: { error: 0.006, bend: 0.03 }, trim: { error: 0.013, bend: 0.0002 } } },
};
// Each material of a wheel is drawn four times, so simpler cars share them.
const SHARED = { full: {}, medium: { disc: 'gloss' }, low: { disc: 'gloss', rubber: 'gloss' } };

const define = ({ name, color, metal, rough, light, coat }) => ({
  name, doubleSided: true, ...(color.length === 4 && { alphaMode: 'BLEND' }), ...(light && { emissiveFactor: light }),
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

const [source, ...wanted] = process.argv.slice(2);
if (!source) throw new Error('Give the path of car.kn5.');
const { spec } = S70_SETUPS.stock, front = spec.wheelbase * (1 - spec.frontWeight);
const all = await readKn5(source), wheelOf = corner => all.filter(mesh => mesh.path.includes(`/WHEEL_${corner}/`));
const tire = corner => boxOf(wheelOf(corner).find(mesh => mesh.material === 'CAR_TYRE').positions);
const fore = tire('LF'), aft = tire('LR'), radius = (fore.high[1] - fore.low[1]) / 2;
const shell = boxOf(all.filter(mesh => mesh.material === '00 - BODY' && !mesh.path.includes('DOOR_')).flatMap(mesh => [...mesh.positions]));
// The original is a little small. Proton's figures: 1809 mm wide, 2627 mm between the axles.
const across = 1.809 / (shell.high[0] - shell.low[0]), along = spec.wheelbase / (fore.middle[2] - aft.middle[2]);
console.log(`scale: ${across.toFixed(4)} across, ${along.toFixed(4)} along; wheel radius ${radius.toFixed(4)}`);

const place = (mesh, point, stretch) => {
  const positions = Float32Array.from(mesh.positions), normals = Float32Array.from(mesh.normals);
  for (let v = 0; v < positions.length; v += 3) {
    positions.set(point(positions[v], positions[v + 1], positions[v + 2]), v);
    const n = stretch.map((s, d) => normals[v + d] / s), length = Math.hypot(...n) || 1;
    normals.set(n.map(value => value / length), v);
  }
  return { ...mesh, positions, normals };
};
const onCar = (x, y, z) => [(x - shell.middle[0]) * across, (y - fore.middle[1]) * across + spec.radius, (z - fore.middle[2]) * along + front];
const kindOf = mesh => {
  if (LEFT_OUT.some(name => mesh.name.startsWith(name))) return;
  return LAMPS[Object.keys(LAMPS).find(name => mesh.name.startsWith(name))] ?? KINDS[mesh.material];
};
const seenOnly = meshes => {
  const seen = visible(meshes.map(mesh => ({ ...mesh, clear: mesh.kind === 'lens' })));
  return meshes.map((mesh, i) => ({ ...mesh, indices: mesh.indices.filter((_, corner) => seen[i][Math.floor(corner / 3)]) })).filter(mesh => mesh.indices.length);
};
const triangles = meshes => meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);

const body = all.filter(mesh => !mesh.path.includes('/WHEEL_')).map(mesh => ({ ...mesh, kind: kindOf(mesh) })).filter(mesh => mesh.kind)
  .map(mesh => place(mesh, onCar, [across, across, along]));
const outside = seenOnly(body);

console.log(`body: ${triangles(body)} triangles, ${triangles(outside)} of them seen`);
const round = spec.radius / radius, wide = 0.215 / (fore.high[0] - fore.low[0]);
const wheel = seenOnly(wheelOf('LF').map(mesh => ({ ...mesh, kind: KINDS[mesh.material] })).filter(mesh => mesh.kind)
  .map(mesh => place(mesh, (x, y, z) => [(x - fore.middle[0]) * wide, (y - fore.middle[1]) * round, (z - fore.middle[2]) * round], [wide, round, round])));
console.log(`wheel: ${triangles(wheel)} triangles`);

// Number plates of our own, where the original has its plates.
const font = new FontLoader().parse(JSON.parse(await fs.readFile(new URL('../node_modules/three/examples/fonts/helvetiker_bold.typeface.json', import.meta.url), 'utf8')));
const original = place(all.find(mesh => mesh.name === 'DEALERPLATE'), onCar, [across, across, along]).positions;
const plates = [true, false].map(nose => {
  const points = [];
  for (let v = 0; v < original.length; v += 3) if (original[v + 2] > 0 === nose) points.push(...original.subarray(v, v + 3));
  const { low, high, middle } = boxOf(points), [width, height, deep] = high.map((v, i) => v - low[i]), lean = -Math.atan2(Math.max(0, deep - 0.012), height);
  return { width, height, put: geometry => fromGeometry(geometry.rotateX(lean).rotateY(nose ? 0 : Math.PI).translate(...middle)) };
});
const platesFor = curveSegments => plates.flatMap(({ width, height, put }) => [
  { kind: 'gloss', ...put(new BoxGeometry(width, height, 0.01)) },
  { kind: 'white', ...put(new TextGeometry('S70 R3', { font, size: 0.066, depth: 0.004, curveSegments, bevelEnabled: false }).center().translate(0, 0, 0.007)) },
]);

for (const [level, { error, wheelError, bend, curves, kinds: special }] of Object.entries(LEVELS)) {
  if (wanted.length && !wanted.includes(level)) continue;
  const glb = createGlb(), used = new Map(), totals = {};
  const car = glb.addNode({ name: 'S70R3', extras: { source: 'scripts/build-s70.mjs' } });
  for (const [part, meshes, most, share] of [['Body', [...outside, ...platesFor(curves)], error, {}], ['Wheel', wheel, wheelError, SHARED[level]]]) {
    const parent = glb.addNode({ name: part, parent: car }), kinds = new Map();
    for (const mesh of meshes) {
      const kind = share[mesh.kind] ?? mesh.kind;
      kinds.set(kind, [...(kinds.get(kind) ?? []), mesh]);
    }
    for (const [kind, list] of kinds) {
      const own = part === 'Body' && special[kind], mesh = simplified(join(list), own?.error ?? most, own?.bend ?? bend), { role } = MATERIALS[kind], name = `${part} ${kind}`;
      if (!mesh.indices.length) continue;
      if (!used.has(kind)) used.set(kind, glb.addMaterial(define(MATERIALS[kind])));
      glb.addNode({ name, parent, extras: { kind, ...(role && { role }) }, mesh: glb.addMesh({ ...mesh, name, material: used.get(kind) }) });
      totals[name] = mesh.indices.length / 3;
    }
  }
  const { gltf, views } = glb.build();
  gltf.extensionsUsed = [...new Set([...(gltf.extensionsUsed ?? []), 'KHR_materials_clearcoat'])];
  const size = await writeGlb(`public/models/s70-${level}.glb`, gltf, views);
  const sum = name => Object.entries(totals).reduce((n, [key, count]) => n + (key.startsWith(name) ? count : 0), 0);
  console.log(`s70-${level}.glb: ${(size / 1024).toFixed(0)} KiB, ${sum('Body')} + 4 x ${sum('Wheel')} = ${sum('Body') + 4 * sum('Wheel')} triangles`, JSON.stringify(totals));
}
