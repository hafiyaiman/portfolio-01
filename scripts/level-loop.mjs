// The GPS file of the resort loop has heights from a coarse survey, which made slopes of up to 47%. This gives the loop the slopes of a
// real mountain road and moves the ground, buildings and trees around it with the road. A route it has levelled says so and is left alone.
// Run: node scripts/level-loop.mjs, then everything from build-route.mjs down in components/game/README.md
import fs from 'node:fs/promises';
import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three';
import { open, readPlain, writePlain } from './lib/plainGlb.mjs';

const root = 'public/maps/genting/', route = 'components/game/environment/gentingRoute.mjs';
/** The steepest the loop gets, and the metres over which its heights are averaged first and between corrections. */
const STEEPEST = 0.135, FIRST = 60, AGAIN = 35;
/** From this far from the road the ground stays where it was. */
const REACH = 260;

const { ROUTE_INFO, ROUTE_POINTS } = await import(`../${route}`);
if (ROUTE_INFO.levelled) { console.log('already levelled'); process.exit(); }
const count = ROUTE_POINTS.length, wrap = i => (i + count) % count;
const steps = ROUTE_POINTS.map(([x, , z], i) => { const [a, , b] = ROUTE_POINTS[wrap(i + 1)]; return Math.hypot(a - x, b - z); });
const pace = steps.reduce((a, b) => a + b, 0) / count;
const blur = (values, metres) => {
  const reach = Math.ceil(metres * 3 / pace);
  return values.map((_, i) => {
    let sum = 0, weights = 0;
    for (let k = -reach; k <= reach; k++) { const weight = Math.exp(-((k * pace / metres) ** 2) / 2); sum += values[wrap(i + k)] * weight; weights += weight; }
    return sum / weights;
  });
};
const limitGrade = values => {
  const above = [...values], below = [...values];
  // Twice round, because the loop is closed.
  for (let k = 0; k < 2 * count; k++) { const i = k % count, b = wrap(i - 1), rise = STEEPEST * steps[b]; above[i] = Math.min(above[i], above[b] + rise); below[i] = Math.max(below[i], below[b] - rise); }
  for (let k = 2 * count - 1; k >= 0; k--) { const i = k % count, b = wrap(i + 1), rise = STEEPEST * steps[i]; above[i] = Math.min(above[i], above[b] + rise); below[i] = Math.max(below[i], below[b] - rise); }
  return above.map((value, i) => (value + below[i]) / 2);
};
let heights = blur(ROUTE_POINTS.map(p => p[1]), FIRST);
for (let pass = 0; pass < 6; pass++) heights = blur(limitGrade(heights), AGAIN);
const moved = heights.map((height, i) => height - ROUTE_POINTS[i][1]);

/** The surface of the pavement for these heights: roadSurfaceHeightAt in track.ts, which knows only the route on disk. */
function surfaceOf(rows) {
  const curve = new CatmullRomCurve3(rows.map(p => new Vector3(...p)), true, 'centripetal');
  curve.arcLengthDivisions = rows.length * 8;
  const total = Math.ceil(curve.getLength() / 6), bins = new Map(), samples = [];
  for (let i = 0; i <= total; i++) {
    const place = t => curve.getPointAt(((t % 1) + 1) % 1), point = place(i / total);
    point.y = [-0.002, -0.001, 0, 0.001, 0.002].reduce((sum, offset) => sum + place((i / total) % 1 + offset).y, 0) / 5;
    const key = `${Math.floor(point.x / 32)}:${Math.floor(point.z / 32)}`;
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(point); samples.push(point);
  }
  const height = (x, z) => {
    let sum = 0, weights = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of bins.get(`${Math.floor(x / 32) + i}:${Math.floor(z / 32) + j}`) ?? []) {
      const weight = Math.exp(-((p.x - x) ** 2 + (p.z - z) ** 2) / 260);
      sum += p.y * weight; weights += weight;
    }
    return sum / weights;
  };
  return { height, samples, curve };
}
const levelled = ROUTE_POINTS.map(([x, , z], i) => [x, Number(heights[i].toFixed(3)), z]), before = surfaceOf(ROUTE_POINTS), after = surfaceOf(levelled);

const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** Metres the ground moves up at a place: with the road beside it, less and less farther out. */
function liftAt(x, z) {
  let wide = 0, wideWeight = 0, least = Infinity;
  ROUTE_POINTS.forEach(([a, , b], i) => {
    const square = (x - a) ** 2 + (z - b) ** 2;
    least = Math.min(least, square);
    if (square > (REACH + 100) ** 2) return;
    const far = 1 / (square + 400) ** 2;
    wide += moved[i] * far; wideWeight += far;
  });
  const away = Math.sqrt(least);
  if (away >= REACH) return 0;
  const near = 1 - smooth((away - 18) / 14), value = near ? (after.height(x, z) - before.height(x, z)) * near : 0;
  return (value + wide / wideWeight * (1 - near)) * (1 - smooth((away - 60) / (REACH - 60)));
}

/** Height of the highest ground at a place, from the triangles of a scene. `ys` can change afterwards. */
function groundOf({ xs, zs, triangles }) {
  const SIZE = 16, bins = new Map();
  triangles.forEach((t, at) => {
    const [x0, x1] = [Math.min(...t.map(i => xs[i])), Math.max(...t.map(i => xs[i]))], [z0, z1] = [Math.min(...t.map(i => zs[i])), Math.max(...t.map(i => zs[i]))];
    for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++) for (let j = Math.floor(z0 / SIZE); j <= Math.floor(z1 / SIZE); j++) {
      const key = i * 100003 + j;
      if (bins.has(key)) bins.get(key).push(at); else bins.set(key, [at]);
    }
  });
  return function* (x, z, ys) {
    for (const at of bins.get(Math.floor(x / SIZE) * 100003 + Math.floor(z / SIZE)) ?? []) {
      const [a, b, c] = triangles[at], area = (xs[b] - xs[a]) * (zs[c] - zs[a]) - (xs[c] - xs[a]) * (zs[b] - zs[a]);
      if (Math.abs(area) < 1e-6) continue;
      const v = ((x - xs[a]) * (zs[c] - zs[a]) - (xs[c] - xs[a]) * (z - zs[a])) / area, w = ((xs[b] - xs[a]) * (z - zs[a]) - (x - xs[a]) * (zs[b] - zs[a])) / area;
      if (v > -1e-6 && w > -1e-6 && v + w < 1 + 1e-6) yield { y: ys[a] + (ys[b] - ys[a]) * v + (ys[c] - ys[a]) * w, corners: triangles[at] };
    }
  };
}
/** Ground this far below the pavement cannot show through it. */
const CLEAR = 0.15;

async function liftScene(name) {
  const ground = { xs: [], zs: [], old: [], now: [], keys: [], write: [], triangles: [] };
  const file = await readPlain(root + name), { gltf } = file, touched = [], done = new Set();
  const parents = new Map(gltf.nodes.flatMap((node, i) => (node.children ?? []).map(child => [child, i])));
  gltf.nodes.forEach((node, at) => {
    if (node.mesh === undefined) return;
    const world = new Matrix4();
    for (let i = at; i !== undefined; i = parents.get(i)) {
      const { matrix, translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } = gltf.nodes[i];
      world.premultiply(matrix ? new Matrix4().fromArray(matrix) : new Matrix4().compose(new Vector3(...translation), new Quaternion(...rotation), new Vector3(...scale)));
    }
    const isGround = /^(Terrain|tinMesh)/.test(node.name), firstOf = new Map();
    const back = world.clone().invert(), place = new Vector3(), at3 = (get, i) => place.set(get(i, 0), get(i, 1), get(i, 2)).applyMatrix4(world);
    const ids = [...new Set(gltf.meshes[node.mesh].primitives.map(p => p.attributes.POSITION))].filter(id => !done.has(id)), arrays = ids.map(id => open(file, id));
    ids.forEach(id => done.add(id));
    // A building moves as one piece.
    const rigid = /^(building_|Landmark_)/.test(node.name) && ids.length > 0;
    let whole = 0;
    if (rigid) {
      const low = [Infinity, Infinity], high = [-Infinity, -Infinity];
      for (const { accessor, get } of arrays) for (let i = 0; i < accessor.count; i++) ['x', 'z'].forEach((axis, k) => { const v = at3(get, i)[axis]; low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
      whole = liftAt((low[0] + high[0]) / 2, (low[1] + high[1]) / 2);
    }
    // The closing underside of the terrain stays level.
    const known = new Map(), floor = node.name === 'Terrain' ? Math.min(...arrays.map(({ accessor, get }) => { let low = Infinity; for (let i = 0; i < accessor.count; i++) low = Math.min(low, get(i, 1)); return low; })) : -Infinity;
    for (const [n, { accessor, get, set }] of arrays.entries()) {
      firstOf.set(ids[n], ground.xs.length);
      const flat = back.elements[4] === 0 && back.elements[6] === 0;
      for (let i = 0; i < accessor.count; i++) {
        const { x, z } = at3(get, i), key = `${x.toFixed(1)},${z.toFixed(1)}`;
        if (!known.has(key)) known.set(key, rigid ? whole : liftAt(x, z));
        if (isGround) {
          const low = get(i, 1) === floor;
          ground.xs.push(x); ground.zs.push(z); ground.old.push(place.y); ground.now.push(place.y + (low ? 0 : known.get(key))); ground.keys.push(low ? null : `${x.toFixed(2)},${z.toFixed(2)}`);
          ground.write.push(y => { at3(get, i).y = y; place.applyMatrix4(back).toArray().forEach((v, axis) => set(i, axis, v)); });
        }
        if (get(i, 1) !== floor) { place.y += known.get(key); place.applyMatrix4(back); if (flat) set(i, 1, place.y); else place.toArray().forEach((v, axis) => set(i, axis, v)); }
      }
    }
    if (isGround) for (const primitive of gltf.meshes[node.mesh].primitives) {
      const first = firstOf.get(primitive.attributes.POSITION), list = primitive.indices === undefined ? null : open(file, primitive.indices);
      const corners = (list?.accessor ?? gltf.accessors[primitive.attributes.POSITION]).count;
      if (first !== undefined) for (let i = 0; i < corners; i += 3) ground.triangles.push([0, 1, 2].map(k => first + (list ? list.get(i + k, 0) : i + k)));
    }
    touched.push(...arrays);
  });
  const under = groundOf(ground), highest = (x, z, ys) => { let y = -Infinity; for (const hit of under(x, z, ys)) y = Math.max(y, hit.y); return y; };
  // Between the corners of a large triangle the ground is straight and the road is not, so it is pressed below the pavement where it would show.
  const twins = new Map(), pressed = new Set();
  ground.keys.forEach((key, i) => { if (key) { if (twins.has(key)) twins.get(key).push(i); else twins.set(key, [i]); } });
  const places = Array.from({ length: Math.ceil(after.curve.getLength() / 2) }, (_, i, all = after.curve.getLength()) => {
    const t = i * 2 / all, p = after.curve.getPointAt(t), { x, z } = after.curve.getTangentAt(t), flat = Math.hypot(x, z);
    return [-7, -4.5, -2, 0, 2, 4.5, 7].map(o => { const px = p.x + z / flat * o, pz = p.z - x / flat * o; return [px, pz, after.height(px, pz) - CLEAR]; });
  }).flat();
  for (let pass = 0, changed = true; changed && pass < 12; pass++) {
    changed = false;
    for (const [x, z, top] of places) for (const { y, corners } of [...under(x, z, ground.now)]) if (y > top + 0.002) {
      changed = true;
      for (const corner of corners) if (ground.keys[corner]) for (const twin of twins.get(ground.keys[corner])) { ground.now[twin] -= y - top; pressed.add(twin); }
    }
  }
  for (const i of pressed) ground.write[i](ground.now[i]);
  for (const { accessor, get } of touched) {
    if (accessor.min) for (const axis of [0, 1, 2]) {
      let least = Infinity, most = -Infinity;
      for (let i = 0; i < accessor.count; i++) { const v = get(i, axis); least = Math.min(least, v); most = Math.max(most, v); }
      accessor.min[axis] = least; accessor.max[axis] = most;
    }
  }
  await writePlain(root + name, file);
  console.log(`${name}: moved ${done.size} arrays, pressed ${pressed.size} of ${ground.xs.length} ground points`);
  return (x, z) => highest(x, z, ground.now) - highest(x, z, ground.old);
}

for (const [scene, trees] of [['blender/course.glb', 'blender/forest.json'], ['hybrid-scenery.glb', 'hybrid-trees.json'], ['custom-scenery.glb', 'custom-trees.json']]) {
  const risen = await liftScene(scene), rows = JSON.parse(await fs.readFile(root + trees, 'utf8'));
  // A tree moves by as much as the ground under it.
  for (const list of Array.isArray(rows) ? [rows] : Object.values(rows)) for (const row of list) {
    const by = risen(row[0], row[2]);
    row[1] = Number((row[1] + (Number.isFinite(by) ? by : liftAt(row[0], row[2]))).toFixed(3));
  }
  await fs.writeFile(root + trees, JSON.stringify(rows));
}
const text = await fs.readFile(route, 'utf8');
await fs.writeFile(route, `${text.slice(0, text.indexOf('export const ROUTE_INFO'))}export const ROUTE_INFO = ${JSON.stringify({ ...ROUTE_INFO, levelled: 'scripts/level-loop.mjs' }, null, 2)};\nexport const ROUTE_POINTS = ${JSON.stringify(levelled)};\n`);
console.log(`moved ${Math.min(...moved).toFixed(1)} to ${Math.max(...moved).toFixed(1)} m, steepest ${(100 * Math.max(...heights.map((h, i) => Math.abs(heights[wrap(i + 1)] - h) / steps[i]))).toFixed(1)}%`);
