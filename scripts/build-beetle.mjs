// Converts the Volkswagen Beetle into public/models/beetle-low.glb, the Yellow Car of the hunt.
// Only the outside is used, at the size of a real one. The original file stays out of this repository.
// Run: node scripts/build-beetle.mjs <beetle.glb> [--out=file]
import sharp from 'sharp';
import { createGlb, readAccessor, readGlb, simplifyMesh, writeGlb } from './lib/glb.mjs';

const args = process.argv.slice(2), out = args.find(arg => arg.startsWith('--out='))?.slice(6) ?? 'public/models/beetle-low.glb';
const source = args.find(arg => !arg.startsWith('--'));
if (!source) throw new Error('Give the path of the Beetle.');

/** The original is a little small. Its nose points to -z, and the front axle belongs at 1.392. */
const SIZE = 1.0735, AXLE = -1.1185, FRONT = 1.392, HUB = [0.6205, 0.2945, AXLE];
const onCar = (x, y, z) => [-SIZE * x, SIZE * y, -SIZE * (z - AXLE) + FRONT], turned = (x, y, z) => [-x, y, -z];
const onHub = (...point) => point.map((v, i) => SIZE * (v - HUB[i])), same = (...normal) => normal;

const KINDS = {
  paint: { name: 'paint', color: [1, 1, 1], metal: 0.1, rough: 0.62, picture: 'skin' },
  chrome: { name: 'chrome', color: [0.533, 0.523, 0.523], metal: 0.95, rough: 0.3 },
  trim: { name: 'black trim', color: [0.012, 0.013, 0.015], metal: 0, rough: 0.6 },
  rubber: { name: 'rubber', color: [0.006, 0.0065, 0.008], metal: 0, rough: 0.95 },
  // Nothing is modelled behind the windows, so they are solid. Marked as transparent they get the smooth material of remoteModel.ts.
  glass: { name: 'dark glass', color: [0.006, 0.008, 0.01], metal: 0.4, rough: 0.06, clear: true },
  indicator: { name: 'indicators', color: [0.2, 0.05, 0.004], metal: 0, rough: 0.4 },
  wheel: { name: 'wheel', color: [1, 1, 1], metal: 0.1, rough: 0.5, picture: 'wheel' },
  // The same lamps as in build-cars.mjs.
  lens: { name: 'lamp covers', color: [0.75, 0.8, 0.85, 0.13], metal: 0.1, rough: 0.05, clear: true },
  head: { name: 'headlights', color: [1, 1, 1], metal: 0, rough: 0.1, light: [0.9, 0.95, 1], role: 'head' },
  tail: { name: 'tail lights', color: [0.16, 0.005, 0.006], metal: 0, rough: 0.4, light: [1, 0.003, 0.0024], role: 'tail' },
};
const ALL = { skin: 'paint', chrome: 'chrome', nodamage: 'trim', undercarriage: 'trim', black: 'rubber', glass: 'glass', tirea0: 'rubber', wheel: 'wheel' };
/** The lamps share their materials, so their place in the original tells them apart. */
function kindOf(material, [x, y, z]) {
  if (material === 'tlights' && z < 0) return 'lens';
  if (material !== 'lights' && material !== 'tlights') return ALL[material];
  if (z < 0) return y <= 0.7 ? 'head' : 'indicator';
  return Math.abs(x) < 0.05 ? 'trim' : 'tail';
}

const { gltf, views } = await readGlb(source), glb = createGlb(), used = new Map(), pictures = [];
const car = glb.addNode({ name: 'BEETLE', extras: { source: 'scripts/build-beetle.mjs' } });
const parents = { Body: glb.addNode({ name: 'Body', parent: car }), Wheel: glb.addNode({ name: 'Wheel', parent: car }) };
const totals = { Body: 0, Wheel: 0 };

function materialOf(kind) {
  if (used.has(kind)) return used.get(kind);
  const { name, color, metal, rough, light, clear, picture } = KINDS[kind];
  if (picture) pictures.push(picture);
  used.set(kind, glb.addMaterial({
    name: `Beetle ${name}`, doubleSided: true, ...(clear && { alphaMode: 'BLEND' }), ...(light && { emissiveFactor: light }),
    pbrMetallicRoughness: { baseColorFactor: color.length === 4 ? color : [...color, 1], metallicFactor: metal, roughnessFactor: rough, ...(picture && { baseColorTexture: { index: pictures.length - 1 } }) },
  }));
  return used.get(kind);
}

for (const { name, primitives } of gltf.meshes) {
  if (name.startsWith('cockpit')) continue;
  const part = name.startsWith('wheel') ? 'Wheel' : 'Body', [place, turn] = part === 'Wheel' ? [onHub, same] : [onCar, turned];
  for (const { attributes, indices, material } of primitives) {
    const read = id => readAccessor(gltf, views, id), points = read(attributes.POSITION), corners = read(indices), kinds = new Map();
    for (let i = 0; i < corners.length; i += 3) {
      const triangle = corners.subarray(i, i + 3), middle = [0, 1, 2].map(d => triangle.reduce((sum, v) => sum + points[v * 3 + d] / 3, 0));
      // One wheel is enough: the game draws it four times.
      if (part === 'Wheel' && (middle[0] < 0 || middle[2] > 0)) continue;
      const kind = kindOf(gltf.materials[material].name, middle);
      if (!KINDS[kind]) throw new Error(`Unknown material in ${name}`);
      if (!kinds.has(kind)) kinds.set(kind, []);
      kinds.get(kind).push(...triangle);
    }
    const moved = (values, how) => values.map((_, i) => how(...values.subarray(i - i % 3, i - i % 3 + 3))[i % 3]);
    const positions = moved(points, place), normals = moved(read(attributes.NORMAL), turn);
    for (const [kind, indices] of kinds) {
      const { role, picture } = KINDS[kind], label = `${part} ${kind}`;
      // Nothing is simplified. This only leaves out the corners of the other kinds.
      const mesh = simplifyMesh({ positions, normals, indices, ...(picture && { uvs: read(attributes.TEXCOORD_0) }) }, { ratio: 1, error: 0 });
      glb.addNode({ name: label, parent: parents[part], extras: { kind, ...(role && { role }) }, mesh: glb.addMesh({ ...mesh, name: label, material: materialOf(kind) }) });
      totals[part] += mesh.indices.length / 3;
    }
  }
}

const built = glb.build();
built.gltf.samplers = [{ magFilter: 9729, minFilter: 9987 }];
built.gltf.images = [];
built.gltf.textures = pictures.map((_, source) => ({ source, sampler: 0 }));
for (const picture of pictures) {
  const { pbrMetallicRoughness: { baseColorTexture } } = gltf.materials.find(({ name }) => name === picture), { bufferView } = gltf.images[gltf.textures[baseColorTexture.index].source];
  const data = await sharp(views[bufferView]).resize(1024, 1024, { withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  built.gltf.images.push({ mimeType: 'image/jpeg', bufferView: built.gltf.bufferViews.push({ buffer: 0, byteLength: data.length }) - 1 });
  built.views.push(data);
}
const size = await writeGlb(out, built.gltf, built.views);
console.log(`${out}: ${(size / 1024).toFixed(0)} KiB, ${totals.Body} + 4 x ${totals.Wheel} = ${totals.Body + 4 * totals.Wheel} triangles`);
