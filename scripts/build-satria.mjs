// Converts the Proton Satria Neo S2000 into public/models/satria-{full,medium,low}.glb and satria-rally.webp.
// Only the outside is used. The original stays out of this repository.
// Run: node --experimental-strip-types scripts/build-satria.mjs <car.glb> [--out=folder] [level ...] ("livery" is a level too)
import { Matrix4, Vector3 } from 'three';
import { SATRIA_LETTERS } from '../components/game/garage/catalog.ts';
import { CARS } from '../components/game/garage/cars.ts';
import { createGlb, readAccessor, readGlb, writeGlb } from './lib/glb.mjs';
import { BODY, LETTERS, livery, SHEET, sheet, SMALL, wheel as wheelPicture } from './cars/satriaPictures.mjs';
import { cut, join, rounded, simplified } from './cars/textured.mjs';
import { visible } from './cars/visible.mjs';

const args = process.argv.slice(2), out = args.find(arg => arg.startsWith('--out='))?.slice(6) ?? 'public/models';
const [model, ...wanted] = args.filter(arg => !arg.startsWith('--'));
if (!model) throw new Error('Give the path of the car (.glb).');

const KINDS = {
  paint: { name: 'paint', color: [1, 1, 1], metal: 0, rough: 0.3, coat: true, picture: 'sheet' },
  /** Vents, mirrors, nets, the scoop's inside and what shows behind the wheels. */
  fitting: { name: 'fittings', color: [1, 1, 1], metal: 0.1, rough: 0.5, picture: 'sheet' },
  mirror: { name: 'mirrors', color: [0.75, 0.77, 0.8], metal: 1, rough: 0.05 },
  // Nothing is modelled behind the windows, so they are not see-through.
  glass: { name: 'dark glass', color: [0.006, 0.008, 0.01], metal: 0.4, rough: 0.06 },
  lens: { name: 'lamp covers', color: [0.75, 0.8, 0.85, 0.13], metal: 0.1, rough: 0.05 },
  head: { name: 'headlights', color: [1, 1, 1], metal: 0, rough: 0.1, light: [0.9, 0.95, 1], role: 'head', picture: 'sheet' },
  tail: { name: 'tail lights', color: [1, 1, 1], metal: 0, rough: 0.12, light: [1, 0.003, 0.0024], role: 'tail', picture: 'sheet', plain: [0.16, 0.005, 0.006] },
  // The third one, high in the middle: only for braking.
  brake: { name: 'brake light', color: [0.16, 0.005, 0.006], metal: 0, rough: 0.3, light: [1, 0.003, 0.0024], role: 'brake' },
  reverse: { name: 'reverse lights', color: [1, 1, 1], metal: 0, rough: 0.12, light: [0.79, 0.89, 1], role: 'reverse', picture: 'sheet', plain: [0.5, 0.55, 0.6] },
  wheel: { name: 'wheel', color: [1, 1, 1], metal: 0.05, rough: 0.5, picture: 'wheel' },
};
/** Surface error in metres, and what a normal or a place on the picture that is off counts for. Dents show most in the paint, so it has its own. */
const LEVELS = {
  full: { error: 0.0003, fitting: 0.0015, wheel: 0.00025, bend: 0.03, sheet: 2048, small: 1024 },
  medium: { error: 0.002, wheel: 0.0012, bend: 0.012, sheet: 2048, small: 512, paint: { error: 0.0007, bend: 0.06 } },
  low: { error: 0.03, wheel: 0.008, bend: 0.0008, sheet: 1024, small: 256, paint: { error: 0.008, bend: 0.0025 } },
};

const { gltf, views } = await readGlb(model), pictures = gltf.images.map(({ bufferView }) => views[bufferView]);
const { spec } = CARS.satria;

/** Every mesh in the space of the whole car. */
const all = [];
(function walk(id, above) {
  const node = gltf.nodes[id], place = above.clone(), spot = new Vector3();
  if (node.matrix) place.multiply(new Matrix4().fromArray(node.matrix));
  // The shell is the wrong way round in the original: its roof reads backwards, and its lamps stand beside their covers.
  const back = /^chassis_/.test(node.name ?? '') ? -1 : 1, flip = place.determinant() * back < 0;
  if (node.mesh !== undefined) for (const { attributes, indices, material } of gltf.meshes[node.mesh].primitives) {
    const positions = Float32Array.from(readAccessor(gltf, views, attributes.POSITION)), normals = Float32Array.from(readAccessor(gltf, views, attributes.NORMAL)), whole = Uint32Array.from(readAccessor(gltf, views, indices));
    for (let v = 0; v < positions.length; v += 3) {
      const [x, y, z] = spot.fromArray(positions, v).applyMatrix4(place);
      positions.set([x * back, y, z], v);
      // Lengths do not matter to the direction, since every part is scaled evenly.
      const [nx, ny, nz] = spot.fromArray(normals, v).transformDirection(place);
      normals.set([nx * back, ny, nz], v);
    }
    if (flip) for (let i = 0; i < whole.length; i += 3) [whole[i], whole[i + 1]] = [whole[i + 1], whole[i]];
    all.push({ name: node.name, material: gltf.materials[material].name, positions, normals, uvs: Float32Array.from(readAccessor(gltf, views, attributes.TEXCOORD_0)), indices: whole });
  }
  for (const child of node.children ?? []) walk(child, place);
})(gltf.scenes[0].nodes[0], new Matrix4());

const boxOf = meshes => {
  const low = [9, 9, 9], high = [-9, -9, -9];
  for (const { positions } of meshes) positions.forEach((x, i) => { low[i % 3] = Math.min(low[i % 3], x); high[i % 3] = Math.max(high[i % 3], x); });
  return { low, high, middle: low.map((x, d) => (x + high[d]) / 2) };
};
const hub = name => boxOf(all.filter(mesh => mesh.name === `${name}_wheel_1_0`)).middle;
const [backLeft, frontLeft, backRight, frontRight] = ['wheel', 'wheel_1', 'wheel_2', 'wheel_3'].map(hub);
// The original stands a little crooked. The line through the middles of its axles is made straight.
const middleOf = (a, b) => (a[0] + b[0]) / 2, foreZ = (frontLeft[2] + frontRight[2]) / 2, aftZ = (backLeft[2] + backRight[2]) / 2;
const slant = (middleOf(frontLeft, frontRight) - middleOf(backLeft, backRight)) / (foreZ - aftZ), size = spec.wheelbase / (foreZ - aftZ), front = spec.wheelbase * (1 - spec.frontWeight);
const onCar = (x, y, z) => [(x - middleOf(backLeft, backRight) - (z - aftZ) * slant) * size, (y - frontLeft[1]) * size + spec.radius, (z - foreZ) * size + front];
const placed = (mesh, place) => {
  const positions = Float32Array.from(mesh.positions);
  for (let v = 0; v < positions.length; v += 3) positions.set(place(...positions.subarray(v, v + 3)), v);
  return { ...mesh, positions };
};
const tire = boxOf(all.filter(({ name }) => name === 'wheel_1_wheel_1_0')), round = spec.radius * 2 / (tire.high[1] - tire.low[1]);
console.log(`scale ${size.toFixed(4)}, wheel ${round.toFixed(4)}, slant ${slant.toFixed(4)}, tire ${((tire.high[0] - tire.low[0]) * size).toFixed(3)} wide, tracks ${[[frontLeft, frontRight], [backLeft, backRight]].map(([a, b]) => ((a[0] - b[0]) * size).toFixed(3))}`);

/** The parts of a mesh that hang together. */
function pieces(mesh) {
  const { positions, indices } = mesh, above = Array.from({ length: positions.length / 3 }, (_, v) => v), spots = new Map();
  const top = v => { while (above[v] !== v) v = above[v] = above[above[v]]; return v; };
  above.forEach((_, v) => { const key = [0, 1, 2].map(d => Math.round(positions[v * 3 + d] * 5e3)).join(); if (spots.has(key)) above[top(v)] = top(spots.get(key)); else spots.set(key, v); });
  for (let i = 0; i < indices.length; i += 3) { above[top(indices[i])] = top(indices[i + 1]); above[top(indices[i + 1])] = top(indices[i + 2]); }
  const lists = new Map();
  for (let i = 0; i < indices.length; i += 3) { const key = top(indices[i]); if (!lists.has(key)) lists.set(key, []); lists.get(key).push(...indices.subarray(i, i + 3)); }
  // Only its own corners, or every small part would carry those of the whole car.
  return [...lists.values()].map(list => {
    const own = [...new Set(list)], at = new Map(own.map((v, i) => [v, i])), pick = (source, n) => Float32Array.from(own.flatMap(v => [...source.subarray(v * n, v * n + n)]));
    return { ...mesh, positions: pick(positions, 3), normals: pick(mesh.normals, 3), uvs: pick(mesh.uvs, 2), indices: Uint32Array.from(list, v => at.get(v)) };
  });
}
const places = ({ uvs, indices }) => { const list = []; for (let i = 0; i < indices.length; i += 3) list.push([0, 1].map(d => (uvs[indices[i] * 2 + d] + uvs[indices[i + 1] * 2 + d] + uvs[indices[i + 2] * 2 + d]) / 3)); return list; };
const circle = (x, y, r) => Array.from({ length: 24 }, (_, i) => [x + r * Math.cos(i * Math.PI / 12), y + r * Math.sin(i * Math.PI / 12)]);
const within = (mesh, left, top, right, bottom) => places(mesh).every(([u, v]) => u > left && u < right && v > top && v < bottom);

const { default: sharp } = await import('sharp');
const colours = await sharp(pictures[0]).removeAlpha().raw().toBuffer();
const yellow = ([u, v]) => { const i = (Math.floor(v * 2047) * 2048 + Math.floor(u * 2047)) * 3, [r, g, b] = colours.subarray(i, i + 3); return r > 60 && Math.abs(g / r - 0.785) < 0.09 && b < r * 0.3; };

/** Our material for each part, with its places moved to where they lie on the sheet. */
function sort(mesh) {
  const on = (part, kind, move) => { const uvs = Float32Array.from(part.uvs); for (let v = 0; v < uvs.length; v += 2) uvs.set(move(uvs[v], uvs[v + 1]), v); return { ...part, kind, uvs }; };
  const small = ([left, top, w, h]) => (u, v) => [(left + 2 + Math.min(1, Math.max(0, u)) * (w - 4)) / SHEET[0], (top + 2 + Math.min(1, Math.max(0, v)) * (h - 4)) / SHEET[1]];
  if (mesh.material === 'chassis_1') return pieces(mesh).map(part => {
    const list = places(part), shown = list.filter(yellow).length / list.length;
    // The faces of the two mirrors.
    if (within(part, 0.19, 0.415, 0.245, 0.465) || within(part, 0.525, 0.415, 0.565, 0.465)) return { ...part, kind: 'mirror' };
    if (list.every(([u]) => u > BODY.from)) return on(part, 'fitting', (u, v) => small(SMALL.side)(v, (u - BODY.from) / (1 - BODY.from)));
    return on(part, shown > 0.04 ? 'paint' : 'fitting', (u, v) => [Math.min(u, BODY.from) * BODY.to / BODY.from, v * SHEET[0] / SHEET[1]]);
  });
  if (mesh.material === 'bump_rear_ok_1') return pieces(mesh).flatMap(part => {
    if (within(part, 0.05, 0.64, 0.44, 0.83)) {
      // The cover of a tail lamp: red above, and below it a clear and an amber window. The picture is upside down.
      // Only the two round lamps in the red light up. The rest of the red is a plain lens.
      let cover = part;
      const lit = [0.231, 0.356].map(x => { const [inside, others] = cut(cover, circle(x, 0.7, 0.045)); cover = others; return on(inside, 'tail', small(SMALL.mixed)); });
      const [clear, red] = cut(cover, [[0.13, 0.748], [0.245, 0.742], [0.4, 0.738], [0.4, 0.83], [0.13, 0.83]]), [back, amber] = cut(clear, [[0.262, 0.7], [0.4, 0.7], [0.4, 0.84], [0.262, 0.84]]);
      return [...lit, on(red, 'fitting', small(SMALL.mixed)), on(back, 'reverse', small(SMALL.mixed)), on(amber, 'fitting', small(SMALL.mixed))];
    }
    if (within(part, 0.93, 0.8, 1, 0.85)) return [{ ...part, kind: 'lens' }];
    const window = /^(boot|door|windscreen|chassis123)/.test(part.name);
    return [window ? { ...part, kind: 'glass' } : on(part, 'fitting', small(SMALL.mixed))];
  });
  if (mesh.material === 'chassis_0') return pieces(mesh).flatMap(part => {
    if (within(part, 0, 0.53, 1.01, 1)) {
      return [on(part, 'fitting', small(SMALL.lamps))];
    }
    if (within(part, 0, 0, 0.4, 0.4) && part.indices.length > 60) {
      const [red, holder] = cut(part, [[-0.01, -0.01], [0.41, -0.01], [0.41, 0.07], [-0.01, 0.07]]);
      // It hangs just inside the rear window, which is not see-through here, so it comes out in front of it.
      return [{ ...placed(red, (x, y, z) => [x, y, z - 0.02]), kind: 'brake' }, on(holder, 'fitting', small(SMALL.lamps))];
    }
    return [];
  });
  // The two bowls of a headlight have no picture of their own. The one of the whole lamp shows both.
  if (mesh.material === 'right_front_light') return pieces(mesh).map(part => {
    const outer = places(part)[0][0] > 0.245, [x, y, r] = outer ? [0.455, 0.797, 0.137] : [0.787, 0.79, 0.122];
    return on(part, 'head', (u, v) => small(SMALL.lamps)(x + (u - (outer ? 0.377 : 0.12)) / 0.124 * r, y + (v - 0.127) / 0.124 * r));
  });
  // Bulbs behind the red covers, and an engine that nobody sees.
  return [];
}

const body = all.filter(({ name }) => !/^wheel/.test(name)).map(mesh => placed(mesh, onCar)).flatMap(sort).filter(({ indices }) => indices.length);
// There is no floor in the original. Without one the whole cabin would count as seen from below.
const { low, high } = boxOf(body.filter(({ kind }) => kind === 'paint')), floor = { positions: Float32Array.from([-0.7, 0.2, low[2] + 0.15, 0.7, 0.2, low[2] + 0.15, 0.7, 0.2, high[2] - 0.15, -0.7, 0.2, high[2] - 0.15]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]) };
const seen = visible([...body.map(mesh => ({ ...mesh, clear: mesh.kind === 'lens' })), floor]);
const outside = body.map((mesh, i) => ({ ...mesh, indices: mesh.indices.filter((_, corner) => seen[i][Math.floor(corner / 3)]) })).filter(({ indices }) => indices.length);
const fine = rounded(outside);
const triangles = meshes => meshes.reduce((sum, { indices }) => sum + indices.length / 3, 0);
console.log(`body: ${triangles(body)} triangles, ${triangles(outside)} of them seen, ${triangles(fine)} when rounded; ${low.map(x => x.toFixed(3))} to ${high.map(x => x.toFixed(3))}`);

/** The windows cut to the size of the letters on them, for the livery. */
function letters(lift) {
  const list = all.filter(({ name, material }) => material === 'bump_rear_ok_1' && /^(boot|chassis123)/.test(name)).map(mesh => placed(mesh, onCar)).flatMap(pieces);
  return list.flatMap(part => Object.entries(LETTERS).flatMap(([, { from: [left, top, w, h], to }]) => {
    if (!part.name.startsWith('boot') && !within(part, 0, 0.15, 1, 0.53) ) return [];
    const [mesh] = cut(part, [[left, top], [left + w, top], [left + w, top + h], [left, top + h]]);
    for (let v = 0; v < mesh.positions.length / 3; v++) {
      const at = v * 3, [x, , z] = mesh.positions.subarray(at, at + 3), [nx, ny, nz] = mesh.normals.subarray(at, at + 3), way = nx * x + ny * 0.3 + nz * (z + 0.3) < 0 ? -1 : 1;
      [nx, ny, nz].forEach((n, d) => { mesh.positions[at + d] += n * way * lift; mesh.normals[at + d] = n * way; });
      const [u, t] = mesh.uvs.subarray(v * 2, v * 2 + 2);
      mesh.uvs.set([to[0] + (u - left) / w * to[2], (to[1] + (t - top) / h * to[3]) * SHEET[0] / SHEET[1]], v * 2);
    }
    return mesh.indices.length ? [{ ...mesh, kind: 'paint', part: 'letters' }] : [];
  }));
}
const wheels = rounded(all.filter(({ name }) => /^wheel_1_/.test(name)).map(mesh => ({
  ...placed(mesh, (x, y, z) => [(x - tire.middle[0]) * size, (y - tire.middle[1]) * round, (z - tire.middle[2]) * round]), kind: 'wheel', uvs: mesh.uvs.map((x, i) => i % 2 ? x : (Math.min(0.998, Math.max(0.002, x)) + (mesh.material === 'wheel_1' ? 1 : 0)) / 2),
})));

const DRAWN = { sheet: facts => sheet(pictures, facts.sheet), wheel: ({ small }) => wheelPicture(pictures, small) };
if (!wanted.length || wanted.includes('livery')) { const { size: bytes } = await (await livery(pictures, 2560)).toFile(`${out}/satria-rally.webp`); console.log(`satria-rally.webp: ${(bytes / 1024).toFixed(0)} KiB`); }
for (const [level, facts] of Object.entries(LEVELS)) {
  if (wanted.length && !wanted.includes(level)) continue;
  const glb = createGlb(), used = new Map(), drawn = [], totals = {}, poor = level === 'low';
  const pictured = kind => KINDS[kind].picture && !(poor && KINDS[kind].role);
  const materialOf = kind => {
    if (used.has(kind)) return used.get(kind);
    const { name, metal, rough, light, coat, picture, plain } = KINDS[kind], shown = pictured(kind), color = !shown && plain || KINDS[kind].color;
    if (shown && !drawn.includes(picture)) drawn.push(picture);
    used.set(kind, glb.addMaterial({
      name: `Satria ${name}`, doubleSided: true, ...(color.length === 4 && { alphaMode: 'BLEND' }), ...(light && { emissiveFactor: light }),
      pbrMetallicRoughness: { baseColorFactor: color.length === 4 ? color : [...color, 1], metallicFactor: metal, roughnessFactor: rough, ...(shown && { baseColorTexture: { index: drawn.indexOf(picture) } }) },
      ...(coat && { extensions: { KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatRoughnessFactor: 0.08 } } }),
    }));
    return used.get(kind);
  };
  const car = glb.addNode({ name: 'SATRIA', extras: { source: 'scripts/build-satria.mjs' } });
  for (const [part, meshes, error] of [['Body', [...(poor ? outside : fine), ...letters(poor ? 0.008 : 0.003)], facts.error], ['Wheel', wheels, facts.wheel]]) {
    const parent = glb.addNode({ name: part, parent: car }), kinds = new Map();
    for (const mesh of meshes) {
      // Clear covers do not show on another car, and its small parts share the paint's picture.
      if (poor && mesh.kind === 'lens') continue;
      const key = `${poor && mesh.kind === 'fitting' ? 'paint' : mesh.kind} ${mesh.part ?? ''}`;
      kinds.set(key, [...(kinds.get(key) ?? []), mesh]);
    }
    for (const [key, list] of kinds) {
      const [kind, fitted] = key.split(' '), whole = join(list, pictured(kind)), { role } = KINDS[kind], name = `${part} ${key.trim()}`;
      const most = kind === 'paint' ? facts.paint?.error ?? error : kind === 'glass' ? Math.min(error, 0.004) : role ? Math.min(error, 0.002) : kind === 'fitting' ? facts.fitting ?? error : error;
      const mesh = fitted || kind === 'brake' ? whole : simplified(whole, most, kind === 'paint' ? facts.paint?.bend ?? facts.bend : facts.bend, false);
      if (!mesh.indices.length) continue;
      if (kind === 'wheel') {
        // Fewer corners cut the round short, which would leave the car floating.
        const reach = axis => mesh.positions.reduce((far, x, i) => i % 3 === axis ? Math.max(far, Math.abs(x)) : far, 0), grow = [1, spec.radius / reach(1), spec.radius / reach(2)];
        mesh.positions = mesh.positions.map((x, i) => x * grow[i % 3]);
      }
      glb.addNode({ name, parent, extras: { kind, ...(role && { role }), ...(fitted && { sourcePart: SATRIA_LETTERS }) }, mesh: glb.addMesh({ ...mesh, name, material: materialOf(kind) }) });
      totals[name] = mesh.indices.length / 3;
    }
  }
  const { gltf: made, views: parts } = glb.build();
  made.extensionsUsed = [...new Set([...(made.extensionsUsed ?? []), 'KHR_materials_clearcoat'])];
  made.samplers = [{ magFilter: 9729, minFilter: 9987 }];
  made.textures = drawn.map((_, source) => ({ source, sampler: 0 }));
  made.images = [];
  for (const name of drawn) {
    const data = await DRAWN[name](facts);
    made.images.push({ name, mimeType: 'image/jpeg', bufferView: made.bufferViews.push({ buffer: 0, byteLength: data.length }) - 1 });
    parts.push(data);
  }
  const bytes = await writeGlb(`${out}/satria-${level}.glb`, made, parts), sum = name => Object.entries(totals).reduce((n, [key, count]) => n + (key.startsWith(name) ? count : 0), 0);
  console.log(`satria-${level}.glb: ${(bytes / 1024).toFixed(0)} KiB, ${sum('Body')} + 4 x ${sum('Wheel')} = ${sum('Body') + 4 * sum('Wheel')} triangles`, JSON.stringify(totals));
}
