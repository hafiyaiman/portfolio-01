// Converts the Civic Type R of the Malaysian police into public/models/civic-{full,medium,low}.glb.
// The car is a GTA V model and its paint a set of GTA V pictures. Only the outside is used. The originals stay out of this repository.
// Run: node --experimental-strip-types scripts/build-civic.mjs <car.yft> <police3.ytd> [--out=folder] [level ...]
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CIVIC_PARTS } from '../components/game/garage/catalog.ts';
import { CARS } from '../components/game/garage/cars.ts';
import { createGlb, writeGlb } from './lib/glb.mjs';
import { readYft, readYtd } from './cars/rsc7.mjs';
import { LETTERS, WINDOWS } from './cars/civicLetters.mjs';
import { visible } from './cars/visible.mjs';

const args = process.argv.slice(2), out = args.find(arg => arg.startsWith('--out='))?.slice(6) ?? 'public/models';
const [model, paint, ...wanted] = args.filter(arg => !arg.startsWith('--'));
if (!model || !paint) throw new Error('Give the paths of the car (.yft) and of its paint (.ytd).');

const KINDS = {
  // The body, and below it on the same picture the insides of the lamps and the red line round the sills.
  // White on the sheet where the chosen colour or a livery comes, see components/game/models/livery.ts. The number plate too.
  paint: { name: 'paint', color: [1, 1, 1], metal: 0, rough: 0.3, coat: true, picture: 'sheet' },
  trim: { name: 'black trim', color: [0.012, 0.013, 0.015], metal: 0, rough: 0.55 },
  carbon: { name: 'carbon', color: [1, 1, 1], metal: 0.2, rough: 0.35, picture: 'carbon' },
  grille: { name: 'grille', color: [1, 1, 1], metal: 0, rough: 0.6, picture: 'grille' },
  badge: { name: 'badges', color: [1, 1, 1], metal: 0.3, rough: 0.3, picture: 'badge', cut: true },
  // Nothing is modelled behind the windows, so they are not see-through.
  glass: { name: 'dark glass', color: [0.006, 0.008, 0.01], metal: 0.4, rough: 0.06 },
  lens: { name: 'lamp covers', color: [0.75, 0.8, 0.85, 0.13], metal: 0.1, rough: 0.05 },
  head: { name: 'headlights', color: [1, 1, 1], metal: 0, rough: 0.1, light: [0.9, 0.95, 1], role: 'head', picture: 'sheet' },
  tail: { name: 'tail lights', color: [0.16, 0.005, 0.006], metal: 0, rough: 0.4, light: [1, 0.003, 0.0024], role: 'tail' },
  reverse: { name: 'reverse lights', color: [0.66, 0.75, 0.81], metal: 0, rough: 0.4, light: [0.79, 0.89, 1], role: 'reverse' },
  beaconLeft: { name: 'left roof light', color: [0.05, 0.16, 0.9], metal: 0, rough: 0.2, light: [0.01, 0.09, 1], role: 'beaconLeft', picture: 'sheet' },
  beaconRight: { name: 'right roof light', color: [0.05, 0.16, 0.9], metal: 0, rough: 0.2, light: [0.01, 0.09, 1], role: 'beaconRight', picture: 'sheet' },
  wheel: { name: 'wheel', color: [1, 1, 1], metal: 0.3, rough: 0.4, picture: 'wheel' },
  rubber: { name: 'tire', color: [0.006, 0.0065, 0.008], metal: 0, rough: 0.95 },
};
/** Where each picture lies on the sheet, in pixels. */
const SHEET = [2048, 2560], PLACES = {
  template: [0, 0, 2048, 2048], vehiclelights: [0, 2048, 512, 512],
  generic_lightbar_glass: [1024, 2272, 512, 256], red: [1560, 2280, 200, 200], badge: [512, 2048, 512, 512],
  'plaque-immatriculation-yvelines': [1024, 2048, 1024, 220],
};
/** Surface error in metres, and what a normal or a place on the picture that is off counts for. Dents show most in the paint, so it has its own. "sheet" is the width of the livery. */
const LEVELS = {
  full: { error: 0.0003, wheel: 0.0004, bend: 0.03, sheet: 2048, small: 512 },
  medium: { error: 0.0014, wheel: 0.0015, bend: 0.02, sheet: 2048, small: 256, paint: { error: 0.0006, bend: 0.08 } },
  low: { error: 0.039, wheel: 0.009, bend: 0.0006, sheet: 1024, small: 256, paint: { error: 0.0115, bend: 0.0018 } },
};
/** Friends' cars have no small pictures: only the sheet and the wheel. */
const PLAIN = { carbon: 'trim', grille: 'trim' };

/** Our material for a part of the original, from its number there and the bone it hangs on. Nothing for the cabin, the engine and the frames printed on the windows. */
function kindOf({ shader }, bone) {
  if (shader === 0) return 'tail';
  if (shader === 1) return /headlight|extralight/.test(bone) ? 'head' : /indicator_[lr]r/.test(bone) ? 'reverse' : 'paint';
  if (shader === 2) return bone === 'steeringwheel' ? undefined : 'badge';
  if (shader === 3) return /^(door|windscreen)/.test(bone) ? undefined : 'carbon';
  if (shader === 5 || shader === 20) return 'grille';
  if ([10, 11, 14, 26].includes(shader)) return 'paint';
  if ([13, 15, 16, 22, 23].includes(shader)) return 'trim';
  if (shader === 18) return /^wind/.test(bone) ? 'glass' : 'lens';
  // The original's own lights inside the bar are flat squares. Here the glass itself lights up.
  if (shader === 25) return { siren_glass1: 'beaconLeft', siren_glass3: 'beaconRight' }[bone] ?? 'trim';
}

const { spec } = CARS.civic, { body, wheel, bones } = await readYft(model), pictures = await readYtd(paint);
const hub = name => bones.find(bone => bone.name === name).place;
const front = spec.wheelbase * (1 - spec.frontWeight), height = (hub('wheel_lf')[2] + hub('wheel_lr')[2]) / 2;
const along = spec.wheelbase / (hub('wheel_lf')[1] - hub('wheel_lr')[1]);
const tire = wheel.flatMap(({ positions }) => [...positions]), reach = axis => tire.filter((_, i) => i % 3 === axis).reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [9, -9]);
const [inner, outer] = reach(0), [low, high] = reach(2), round = spec.radius * 2 / (high - low);
const onCar = (x, y, z) => [-x, z - height + spec.radius, (y - hub('wheel_lf')[1]) * along + front];
const onHub = (x, y, z) => [(inner + outer) / 2 - x, (z - (low + high) / 2) * round, y * round];
console.log(`along x ${along.toFixed(4)}, wheel x ${round.toFixed(4)}, ${(outer - inner).toFixed(3)} wide`);

/** The part of a build that this belongs to, if not every car has it. */
function partOf(bone) {
  if (bone === 'plate_front' || bone === 'plate_rear') return 'plate';
  if (bone === 'misc_a' || /^siren/.test(bone)) return 'roofBar';
}

/** One mesh for each kind and part, with the corners of the others left out. Places on a small picture move to where it lies on the sheet. */
function sort(meshes, place, kindFor) {
  return meshes.flatMap(mesh => {
    const kinds = new Map();
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const corners = mesh.indices.subarray(i, i + 3), bone = mesh.bones[corners[0]], kind = kindFor(mesh, bone);
      if (!kind) continue;
      const key = `${kind} ${partOf(bone) ?? ''}`;
      if (!kinds.has(key)) kinds.set(key, []);
      kinds.get(key).push(...corners);
    }
    const positions = Float32Array.from(mesh.positions), normals = Float32Array.from(mesh.normals);
    for (let v = 0; v < positions.length; v += 3) {
      positions.set(place(...positions.subarray(v, v + 3)), v);
      normals.set([-normals[v], normals[v + 2], normals[v + 1]], v);
    }
    const source = mesh.second ?? mesh.picture;
    return [...kinds].map(([key, indices]) => {
      const [kind, part] = key.split(' '), uvs = Float32Array.from(mesh.second ? mesh.uvs2 : mesh.uvs), spot = KINDS[kind].picture === 'sheet' && PLACES[source];
      if (KINDS[kind].picture === 'sheet' && !spot) throw new Error(`${source} is not on the sheet`);
      if (part === 'plate' && spot) {
        // The plate is a strip across its picture. Here it fills its place.
        for (const axis of [0, 1]) {
          const all = indices.map(v => uvs[v * 2 + axis]), low = Math.min(...all), high = Math.max(...all);
          for (const v of new Set(indices)) uvs[v * 2 + axis] = (uvs[v * 2 + axis] - low) / (high - low);
        }
      }
      // Two pixels inside the edge, so that no neighbour shows.
      if (spot) for (let i = 0; i < uvs.length; i++) uvs[i] = (spot[i % 2] + 2 + Math.min(1, Math.max(0, uvs[i])) * (spot[2 + i % 2] - 4)) / SHEET[i % 2];
      return { kind, part, positions, normals, uvs, indices };
    });
  });
}

/** One mesh from many, without corners that are the same twice. */
function join(meshes, textured) {
  const spots = new Map(), positions = [], normals = [], uvs = [], indices = [];
  for (const mesh of meshes) for (const v of mesh.indices) {
    const p = mesh.positions.subarray(v * 3, v * 3 + 3), n = mesh.normals.subarray(v * 3, v * 3 + 3), uv = mesh.uvs.subarray(v * 2, v * 2 + 2);
    const key = `${[...p].map(x => Math.round(x * 1e4))} ${[...n].map(x => Math.round(x * 20))} ${textured ? [...uv].map(x => Math.round(x * 8192)) : ''}`;
    if (!spots.has(key)) { spots.set(key, positions.length / 3); positions.push(...p); normals.push(...n); uvs.push(...uv); }
    indices.push(spots.get(key));
  }
  const whole = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    if (a !== b && b !== c && c !== a) whole.push(a, b, c);
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), ...(textured && { uvs: Float32Array.from(uvs) }), indices: Uint32Array.from(whole) };
}

function simplified({ positions, normals, uvs, indices }, error, bend, tiled) {
  const count = positions.length / 3, width = uvs ? 5 : 3, values = new Float32Array(count * width), scale = MeshoptSimplifier.getScale(positions, 3);
  for (let v = 0; v < count; v++) { values.set(normals.subarray(v * 3, v * 3 + 3), v * width); if (uvs) values.set(uvs.subarray(v * 2, v * 2 + 2), v * width + 3); }
  // A place on the livery that is off by a hundredth is two centimetres of paint. Repeated patterns may slip more.
  const weights = [bend, bend, bend, ...(uvs ? [tiled ? 0.002 : 0.5, tiled ? 0.002 : 0.5] : [])].map(weight => weight / scale);
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, values, width, weights, null, 3, error, ['ErrorAbsolute', 'Prune']);
  const [remap, size] = MeshoptSimplifier.compactMesh(kept), pick = (source, n) => {
    const result = new Float32Array(size * n);
    for (let v = 0; v < remap.length; v++) if (remap[v] < size) result.set(source.subarray(v * n, v * n + n), remap[v] * n);
    return result;
  };
  return { positions: pick(positions, 3), normals: pick(normals, 3), ...(uvs && { uvs: pick(uvs, 2) }), indices: kept };
}

const sorted = sort(body, onCar, kindOf), look = meshes => new Map(visible(meshes.map(mesh => ({ ...mesh, clear: mesh.kind === 'lens' }))).map((seen, i) => [meshes[i], seen]));
// What lies behind the roof bar and the plates shows on a car without them.
const seen = new Map([...look(sorted), ...look(sorted.filter(({ part }) => !part))]);
const outside = sorted.map(mesh => ({ ...mesh, indices: mesh.indices.filter((_, corner) => seen.get(mesh)[Math.floor(corner / 3)]) })).filter(mesh => mesh.indices.length);
/** The panes cut to the size of the letters on them, for a livery that has some. */
function letters(lift, few) {
  const result = { kind: 'paint', part: 'letters', positions: [], normals: [], uvs: [], indices: [] };
  for (const mesh of body) for (let i = 0; i < mesh.indices.length; i += 3) {
    const corners = mesh.indices.subarray(i, i + 3), bone = mesh.bones[corners[0]];
    // The foot of the mirror fills a gap in the windscreen, and the banner runs over it.
    const foot = mesh.shader === 13 && bone === 'misc_d' && corners.every(v => mesh.positions[v * 3 + 1] > 0.2 && Math.abs(mesh.positions[v * 3]) < 0.5);
    const window = foot ? WINDOWS.windscreen : mesh.shader === 18 && WINDOWS[bone];
    // The names on the side windows are too small to read on another car.
    if (!window || few && window[0] !== 'banner' && window[0] !== 'rear') continue;
    const [left, top, w, h] = LETTERS[window[0]];
    let shape = [...corners].map(v => { const p = [...mesh.positions.subarray(v * 3, v * 3 + 3)]; return [...p, ...mesh.normals.subarray(v * 3, v * 3 + 3), ...window[1](p)]; });
    for (const inside of [p => p[6], p => 1 - p[6], p => p[7], p => 1 - p[7]]) shape = shape.flatMap((a, n) => {
      const b = shape[(n + 1) % shape.length], [da, db] = [inside(a), inside(b)];
      return [...(da >= 0 ? [a] : []), ...(da >= 0 !== db >= 0 ? [a.map((x, k) => x + (b[k] - x) * da / (da - db))] : [])];
    });
    const first = result.positions.length / 3;
    for (const [x, y, z, nx, ny, nz, u, v] of shape) {
      // Out of the car, whichever way the pane faces.
      const out = (nx * x + ny * y + nz * (z + 0.3) < 0 ? -1 : 1) * lift;
      result.positions.push(...onCar(x + nx * out, y + ny * out, z + nz * out));
      result.normals.push(-nx * Math.sign(out), nz * Math.sign(out), ny * Math.sign(out));
      result.uvs.push((left + u * w) / 1400, (top + v * h) / 1400 * PLACES.template[3] / SHEET[1]);
    }
    for (let n = 2; n < shape.length; n++) result.indices.push(first, first + n - 1, first + n);
  }
  return { ...result, positions: Float32Array.from(result.positions), normals: Float32Array.from(result.normals), uvs: Float32Array.from(result.uvs) };
}
const wheels = sort(wheel, onHub, ({ shader }) => shader === 17 ? 'wheel' : 'rubber');
const triangles = meshes => meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
console.log(`body: ${triangles(sorted)} triangles, ${triangles(outside)} of them seen; wheel: ${triangles(wheels)}`);

const imageOf = name => { const { data, width, height } = pictures.get(name); return sharp(data, { raw: { width, height, channels: 4 } }); };
const solid = (name, background) => imageOf(name).flatten({ background });
/** The body without a livery. The corner is black: door frames and other insides are there. */
const BARE = '<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048"><rect width="2048" height="2048" fill="#fff"/><rect x="1789" y="1861" width="259" height="187" fill="#000"/></svg>';
async function sheet(width) {
  const parts = await Promise.all(Object.entries(PLACES).map(async ([name, [left, top, w, h]]) => ({
    input: await (name === 'template' ? sharp(Buffer.from(BARE)) : name === 'plaque-immatriculation-yvelines' ? sharp({ create: { width: w, height: h, channels: 3, background: '#080808' } }) : solid(name, name === 'badge' ? '#ffffff' : name === 'generic_lightbar_glass' ? '#b8c4d8' : '#050505')).resize(w, h, { fit: 'fill' }).png().toBuffer(), left, top,
  })));
  const whole = await sharp({ create: { width: SHEET[0], height: SHEET[1], channels: 3, background: '#050505' } }).composite(parts).png().toBuffer();
  return sharp(whole).resize(width).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer();
}
const DRAWN = {
  sheet: ({ sheet: width }) => sheet(width),
  carbon: () => solid('mat_carbon', '#050505').jpeg({ quality: 85 }).toBuffer(),
  // The holes are black: behind them is only the empty inside of the car.
  grille: () => solid('grill1a', '#020202').resize(128, 64).jpeg({ quality: 88 }).toBuffer(),
  badge: ({ small }) => imageOf('badge').resize(small).png({ palette: true }).toBuffer(),
  wheel: ({ small }) => solid('wheels', '#050505').resize(small).jpeg({ quality: 88 }).toBuffer(),
};

/** Too small or too flat to simplify. */
const KEPT = new Set(['badge', 'beaconLeft', 'beaconRight', 'reverse']);
for (const [level, facts] of Object.entries(LEVELS)) {
  if (wanted.length && !wanted.includes(level)) continue;
  const glb = createGlb(), used = new Map(), drawn = [], totals = {}, poor = level === 'low';
  const pictured = kind => KINDS[kind].picture && !(poor && KINDS[kind].role);
  const materialOf = kind => {
    if (used.has(kind)) return used.get(kind);
    const { name, color, metal, rough, light, coat, cut, picture } = KINDS[kind], shown = pictured(kind);
    if (shown && !drawn.includes(picture)) drawn.push(picture);
    used.set(kind, glb.addMaterial({
      name: `Civic ${name}`, doubleSided: true, ...(color.length === 4 && { alphaMode: 'BLEND' }), ...(cut && { alphaMode: 'MASK' }), ...(light && { emissiveFactor: light }),
      pbrMetallicRoughness: { baseColorFactor: color.length === 4 ? color : [...color, 1], metallicFactor: metal, roughnessFactor: rough, ...(shown && { baseColorTexture: { index: drawn.indexOf(picture) } }) },
      ...(coat && { extensions: { KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatRoughnessFactor: 0.08 } } }),
    }));
    return used.get(kind);
  };
  const car = glb.addNode({ name: 'CIVIC', extras: { source: 'scripts/build-civic.mjs' } });
  for (const [part, meshes, error] of [['Body', [...outside, letters(poor ? 0.008 : 0.003, poor)], facts.error], ['Wheel', wheels, facts.wheel]]) {
    const parent = glb.addNode({ name: part, parent: car }), kinds = new Map();
    for (const mesh of meshes) {
      // Clear covers and the holders of the plates do not show on another car.
      if (poor && (mesh.kind === 'lens' || mesh.part === 'plate' && mesh.kind === 'trim')) continue;
      let own = mesh, kind = poor ? PLAIN[mesh.kind] ?? mesh.kind : mesh.kind;
      if (poor && kind === 'badge') {
        // Of the badges only the two big ones are left, on the sheet. The letters are too small to see on another car.
        const [left, top, w, h] = PLACES.badge, indices = [];
        for (let i = 0; i < mesh.indices.length; i += 3) if (mesh.indices.slice(i, i + 3).every(v => mesh.uvs[v * 2 + 1] < 0.45)) indices.push(...mesh.indices.slice(i, i + 3));
        own = { ...mesh, indices, uvs: mesh.uvs.map((x, i) => (i % 2 ? top + x * h : left + x * w) / SHEET[i % 2]) };
        kind = 'paint';
      }
      const key = `${kind} ${mesh.part ?? ''}`;
      kinds.set(key, [...(kinds.get(key) ?? []), own]);
    }
    for (const [key, list] of kinds) {
      const [kind, fitted] = key.split(' '), whole = join(list, pictured(kind)), { role } = KINDS[kind], name = `${part} ${key.trim()}`;
      const most = kind === 'paint' ? facts.paint?.error ?? error : kind === 'rubber' ? error / 2 : kind === 'glass' ? Math.min(error, 0.006) : error;
      const mesh = KEPT.has(kind) || fitted && kind === 'paint' ? whole : simplified(whole, most, kind === 'paint' ? facts.paint?.bend ?? facts.bend : facts.bend, kind === 'carbon' || kind === 'grille');
      if (!mesh.indices.length) continue;
      if (kind === 'wheel') {
        // Fewer corners cut the round of the wheel and its tire short, which would leave the car floating.
        const reach = ({ positions }, axis) => positions.reduce((most, x, i) => i % 3 === axis ? Math.max(most, Math.abs(x)) : most, 0);
        const grow = [1, reach(whole, 1) / reach(mesh, 1), reach(whole, 2) / reach(mesh, 2)];
        mesh.positions = mesh.positions.map((x, i) => x * grow[i % 3]);
      }
      glb.addNode({ name, parent, extras: { kind, ...(role && { role }), ...(fitted && { sourcePart: CIVIC_PARTS[fitted] }) }, mesh: glb.addMesh({ ...mesh, name, material: materialOf(kind) }) });
      totals[name] = mesh.indices.length / 3;
    }
  }
  const { gltf, views } = glb.build();
  gltf.extensionsUsed = [...new Set([...(gltf.extensionsUsed ?? []), 'KHR_materials_clearcoat'])];
  gltf.samplers = [{ magFilter: 9729, minFilter: 9987 }];
  gltf.textures = drawn.map((_, source) => ({ source, sampler: 0 }));
  gltf.images = [];
  for (const name of drawn) {
    const data = await DRAWN[name](facts);
    gltf.images.push({ name, mimeType: name === 'badge' ? 'image/png' : 'image/jpeg', bufferView: gltf.bufferViews.push({ buffer: 0, byteLength: data.length }) - 1 });
    views.push(data);
  }
  const size = await writeGlb(`${out}/civic-${level}.glb`, gltf, views), sum = name => Object.entries(totals).reduce((n, [key, count]) => n + (key.startsWith(name) ? count : 0), 0);
  console.log(`civic-${level}.glb: ${(size / 1024).toFixed(0)} KiB, ${sum('Body')} + 4 x ${sum('Wheel')} = ${sum('Body') + 4 * sum('Wheel')} triangles`, JSON.stringify(totals));
}
