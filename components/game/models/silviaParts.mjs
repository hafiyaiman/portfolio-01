// The part map of the Silvia S15 kit: what each source part is and how it is drawn.
// The kit holds several versions of most parts in one place, for a coupe and a
// convertible. Only parts listed here are exported. Seen from the driver, +x is left.
import { DoubleSide, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, BufferGeometry, BufferAttribute, CylinderGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const standard = (name, color, more) => new MeshStandardMaterial({ name, color, side: DoubleSide, ...more });
const physical = (name, color, more) => new MeshPhysicalMaterial({ name, color, side: DoubleSide, ...more });
const cover = { metalness: 0.08, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, depthWrite: false };
export const MATERIALS = {
  paint: physical('Silvia pearl silver', '#bbc7ce', { metalness: 0.68, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12 }),
  trim: standard('Graphite trim', '#151b20', { roughness: 0.65 }),
  glass: physical('Smoked glass', '#25414d', { metalness: 0.35, roughness: 0.13, transparent: true, opacity: 0.68, depthWrite: false }),
  alloy: standard('Brushed alloy', '#a2abb2', { metalness: 0.85, roughness: 0.28 }),
  tire: standard('Tire rubber', '#111316', { roughness: 0.95 }),
  steel: standard('Chassis steel', '#343a40', { metalness: 0.65, roughness: 0.55 }),
  casting: standard('Engine block', '#555d65', { metalness: 0.75, roughness: 0.35 }),
  camCover: standard('SR20 Red Cam Cover', '#b91c1c', { metalness: 0.5, roughness: 0.3 }),
  exhaust: standard('Exhaust steel', '#78716c', { metalness: 0.85, roughness: 0.3 }),
  clearCover: physical('Headlight covers', '#e8f4fc', { ...cover, opacity: 0.18 }),
  redCover: physical('Taillight covers', '#c81e23', { ...cover, metalness: 0.1, roughness: 0.08, clearcoatRoughness: 0.06, opacity: 0.62 }),
  head: standard('HeadlightsBig', '#ffffff', { emissive: '#fff0db', emissiveIntensity: 3.5, roughness: 0.1 }),
  signal: standard('SignalLights', '#ff9500', { emissive: '#ff7b00', emissiveIntensity: 3, roughness: 0.15 }),
  tail: standard('Taillights', '#4a0c0e', { emissive: '#ff0a08', emissiveIntensity: 0.8 }),
  brake: standard('BrakeLights', '#4a0c0e', { emissive: '#ff0a08', emissiveIntensity: 0 }),
  reverse: standard('ReverseLights', '#d5e1e9', { emissive: '#e6f2ff', emissiveIntensity: 0 }),
};
const LAMPS = new Set(['head', 'signal', 'tail', 'brake', 'reverse']);

/** Not a part of the kit: fittings of the body frame that only show without a bonnet. */
export const BAY_FITTINGS = 2820;
/** Made here, because the kit has no brakes. */
export const BRAKE_DISC = 1001;

const PARTS = new Map();
/**
 * kind: how far the lighter cars may simplify it (scripts/build-car-lods.mjs).
 * look: a material, or a function of the source mesh's name; null leaves the mesh out.
 * split: gives single triangles another look. It gets their centre, normal and the
 *   connected piece they belong to; { look, part } also moves them to another part.
 * flip: the source faces inward. minus: drop surfaces that this part also has.
 */
const add = (group, kind, look, parts, more = {}) => {
  for (const [id, label] of Object.entries(parts)) PARTS.set(Number(id), { group, kind, look, label, ...more });
};
const byName = name => /body/.test(name) ? 'paint' : 'trim';

// Bodywork
add('Panels', 'panels', byName, {
  103: 'Shell, flared arches', 104: 'Shell, wide arches', 105: 'Shell, slim arches',
  256: 'Rear bumper', 259: 'Rear bumper, street', 260: 'Rear bumper, track',
  263: 'Front bumper, street 01', 270: 'Front bumper, street 02', 278: 'Front bumper, track',
  63: 'Side skirt -x', 69: 'Side skirt +x', 67: 'Side skirt -x, extended', 73: 'Side skirt +x, extended',
  68: 'Side skirt -x, street', 74: 'Side skirt +x, street',
  164: 'Bonnet, vented', 165: 'Bonnet', 48: 'Lip spoiler',
});
// The mouth, its bar and the plate holder are loose pieces inside the bumper.
add('Panels', 'panels', 'paint', { 272: 'Front bumper' }, { split: ({ piece }) => piece.count < 100 ? 'trim' : 'paint' });
add('Panels', 'panels', 'paint', {
  10: 'Boot lid', 240: 'Door -x', 241: 'Door +x', 65: 'Side skirt -x, wide', 71: 'Side skirt +x, wide',
  214: 'Front fender -x, flared', 219: 'Front fender +x, flared', 215: 'Front fender -x, slim', 220: 'Front fender +x, slim',
  217: 'Front fender -x, wide', 222: 'Front fender +x, wide', 218: 'Front fender -x, vented', 223: 'Front fender +x, vented',
});
add('Panels', 'panels', 'trim', {
  216: 'Front fender -x, slim black', 221: 'Front fender +x, slim black', 8: 'Boot liner', 9: 'Boot lid, stripped',
  47: 'GT wing 01', 53: 'GT wing 02', 54: 'GT wing 03',
});
add('Panels', 'panels', 'paint', { 51: 'Raised wing' });
add('Panels', 'panels', 'paint', { 120: 'Mirror -x', 122: 'Mirror +x' }, {
  split: ({ center: { x, y, z }, normal }) => Math.abs(x) < 0.76 ? 'trim'
    : Math.abs(normal.z) > 0.8 && Math.abs(x) > 0.785 && Math.abs(x) < 0.957 && y > 0.893 && y < 1.005 && z > 0.319 && z < 0.389 ? 'alloy' : 'paint',
});
add('Panels', 'badge', 'alloy', { 80: 'Badge -x, spec R', 82: 'Badge +x, spec R', 145: 'Rear badge', 147: 'Bonnet badge' });
add('Glass', 'panels', 'glass', { 0: 'Windscreen', 98: 'Rear window', 75: 'Quarter window -x', 77: 'Quarter window +x', 236: 'Door window -x', 238: 'Door window +x' });

// Body frame of the coupe. 284 is the convertible's.
add('Chassis', 'structure', 'steel', { 2: 'Rear brace', 3: 'Rear wheel arches', 4: 'Floor pan', 5: 'Front wheel arch -x', 6: 'Front wheel arch +x' });
add('Chassis', 'structure', name => /frame/.test(name) ? 'steel' : 'trim', { 282: 'Body frame' }, {
  // Its second mesh holds window seals and wipers, and the boxes and bottles beside the engine.
  split: ({ look, piece: { min, max } }) => look === 'trim' && min.z > 0.62 && max.y < 0.85 ? { look, part: BAY_FITTINGS } : look,
});

// Cabin
add('Cabin', 'cabin', 'trim', {
  152: 'Interior shell', 243: 'Dashboard top', 87: 'Rear seat', 89: 'Seat -x', 91: 'Seat +x', 234: 'Door card -x', 235: 'Door card +x',
});
add('Cabin', 'cabin', name => /parkingbrake/.test(name) ? null : 'trim', { 250: 'Dashboard and console' });
add('Cabin', 'cabin', name => /interior2/.test(name) ? 'trim' : null, { 46: 'Steering wheel' }, {
  place: new Matrix4().makeTranslation(-0.371, 0.805, 0.128).multiply(new Matrix4().makeRotationX(-1.318)),
});

// Engine: the complete standard set
add('Engine', 'structure', 'casting', { 12: 'Gearbox' });
add('Engine', 'structure', 'trim', { 102: 'Radiator' });
add('Engine', 'structure', 'alloy', { 151: 'Intercooler', 154: 'Intercooler pipe -x', 157: 'Intercooler pipe +x' });
add('Engine', 'bay', 'exhaust', { 205: 'Turbo and manifold' });
add('Engine', 'bay', 'alloy', { 286: 'Intake', 38: 'Strut brace' });
add('Engine', 'bay', name => /set2_stock/.test(name) ? 'camCover' : /belts/.test(name) ? 'trim' : /stage2/.test(name) ? 'alloy' : 'casting', { 229: 'SR20DET engine' });

// Running gear
add('Suspension', 'structure', 'steel', {
  13: 'Rear anti-roll bar', 14: 'Front tie rods', 30: 'Rear floor brace', 31: 'Front brace', 32: 'Front cross brace', 33: 'Front lower brace',
  34: 'Rear subframe', 35: 'Front subframe and rack', 39: 'Front struts', 124: 'Rear lower arms', 125: 'Front lower arms',
  160: 'Rear hub carriers', 161: 'Front knuckles', 209: 'Rear upper arms', 251: 'Rear struts',
});
add('Suspension', 'structure', 'steel', { 232: 'Propshaft' }, { place: new Matrix4().makeTranslation(0, 0.32, -0.44) });
add('Suspension', 'structure', 'casting', { 242: 'Differential' });
add('Suspension', 'structure', 'exhaust', { 224: 'Exhaust, front', 226: 'Exhaust, rear' });

// Lamps
add('Headlights', 'lamps', 'alloy', { 173: 'Headlamp reflector -x', 190: 'Headlamp reflector +x' });
add('Headlights', 'lamps', 'clearCover', { 169: 'Headlamp cover -x', 170: 'Headlamp cover +x' }, { flip: true });
add('Headlights', 'lamps', 'head', { 175: 'Headlamp -x', 192: 'Headlamp +x' }, { flip: true });
// The other two bulbs of this part sit in the main beam.
add('Headlights', 'lamps', 'signal', { 176: 'Indicator -x', 193: 'Indicator +x' }, { flip: true, split: ({ look, center }) => Math.abs(center.x) > 0.69 ? look : null });
add('Headlights', 'lamps', 'trim', { 58: 'Fog lamp housing' }, { minus: 57 });
add('Headlights', 'lamps', 'alloy', { 57: 'Fog lamp reflector', 267: 'Fog lamps, street 02' });
add('Headlights', 'lamps', 'clearCover', { 56: 'Fog lamp cover' });
const inReverseLamp = ({ x, y }) => Math.abs(x) < 0.49 && y < 0.815;
add('Taillights', 'lamps', 'trim', { 23: 'Tail lamp housing -x', 28: 'Tail lamp housing +x', 254: 'High brake light housing' });
add('Taillights', 'lamps', 'tail', { 25: 'Tail lamp -x', 29: 'Tail lamp +x' }, { flip: true, split: ({ center }) => inReverseLamp(center) ? 'reverse' : 'tail' });
add('Taillights', 'lamps', 'redCover', { 17: 'Tail lamp cover -x', 20: 'Tail lamp cover +x' }, { flip: true, split: ({ center }) => inReverseLamp(center) ? 'clearCover' : 'redCover' });
// The kit has it upright inside, where three layers of smoked glass hide it. Here it lies on the rear window.
const ON_WINDOW = new Matrix4().makeShear(0, 0, 0, 2.245, 0, 0).setPosition(0, 0, -2.41);
add('Taillights', 'lamps', 'brake', { 255: 'High brake light' }, { flip: true, once: true, place: ON_WINDOW });
add('Taillights', 'lamps', 'brake', { 49: 'Wing brake light' }, { flip: true });
add('Taillights', 'lamps', 'redCover', { 50: 'Wing brake light cover' });

// Wheel
add('Wheel', 'rim', 'alloy', { 44: 'Rim' });
add('Wheel', 'tire', 'tire', { 289: 'Tyre' }, { flip: true });

export const KIT_PARTS = new Set(PARTS.keys());
export const partId = mesh => Number(mesh.name.match(/^mesh(\d*)_/)?.[1] || 0);

const cornerKey = (position, i) => `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
const faceKey = (position, i) => [0, 1, 2].map(k => cornerKey(position, i + k)).sort().join(' ');

/** The source as loose triangles in the car's space: metres, y up, nose at +z. */
function triangles(mesh, { place, flip }) {
  // Vertices are stored assembled, z up. The parents only spread the kit out for display.
  let geometry = mesh.geometry.clone().rotateX(-Math.PI / 2);
  if (place) geometry.applyMatrix4(place);
  if (flip) {
    const { index } = geometry;
    for (let i = 0; i < index.count; i += 3) {
      const second = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, second);
    }
    geometry.computeVertexNormals();
  }
  for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
  if (geometry.index) geometry = geometry.toNonIndexed();
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  return geometry;
}

/** For each triangle, the connected piece it is in: its bounds and number of triangles. */
function piecesOf(position) {
  const parent = new Map();
  const find = key => { let root = key; while (parent.get(root) !== root) root = parent.get(root); while (key !== root) { const next = parent.get(key); parent.set(key, root); key = next; } return root; };
  const first = [];
  for (let i = 0; i < position.count; i += 3) {
    const keys = [0, 1, 2].map(k => cornerKey(position, i + k));
    for (const key of keys) if (!parent.has(key)) parent.set(key, key);
    parent.set(find(keys[1]), find(keys[0]));
    parent.set(find(keys[2]), find(keys[0]));
    first.push(keys[0]);
  }
  const pieces = new Map(), point = new Vector3();
  return first.map((key, t) => {
    const root = find(key);
    if (!pieces.has(root)) pieces.set(root, { count: 0, min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) });
    const piece = pieces.get(root);
    piece.count++;
    for (let k = 0; k < 3; k++) { point.fromBufferAttribute(position, t * 3 + k); piece.min.min(point); piece.max.max(point); }
    return piece;
  });
}

function finish(geometry, name, look, { group, kind, label }, id) {
  const part = new Mesh(mergeVertices(geometry), MATERIALS[look]);
  part.name = name;
  const lit = LAMPS.has(look);
  part.userData = { sourcePart: id, label, kind, role: lit ? look : group, group: look === 'reverse' ? 'ReverseLights' : group, editable: true };
  return part;
}

/** The finished meshes of a source mesh; none when the car does not use it. `find` gives another part's meshes. */
export function finishedParts(mesh, find) {
  const id = partId(mesh), entry = PARTS.get(id);
  if (!entry) return [];
  const look = typeof entry.look === 'function' ? entry.look(mesh.name) : entry.look;
  if (!look) return [];
  const source = triangles(mesh, entry), { position, normal } = source.attributes;
  const skip = new Set();
  if (entry.minus !== undefined) for (const other of find(entry.minus)) {
    const { position: taken } = triangles(other, PARTS.get(entry.minus)).attributes;
    for (let i = 0; i < taken.count; i += 3) skip.add(faceKey(taken, i));
  }
  const pieces = entry.split && piecesOf(position), sorted = new Map();
  const center = new Vector3(), facing = new Vector3(), corner = new Vector3();
  for (let i = 0; i < position.count; i += 3) {
    if (entry.minus !== undefined || entry.once) {
      const key = faceKey(position, i);
      if (skip.has(key)) continue;
      if (entry.once) skip.add(key);
    }
    let result = look;
    if (entry.split) {
      center.set(0, 0, 0); facing.set(0, 0, 0);
      for (let k = 0; k < 3; k++) { center.add(corner.fromBufferAttribute(position, i + k)); facing.add(corner.fromBufferAttribute(normal, i + k)); }
      result = entry.split({ look, center: center.divideScalar(3), normal: facing.normalize(), piece: pieces[i / 3] });
      if (!result) continue;
    }
    const { look: material, part } = typeof result === 'string' ? { look: result, part: id } : result;
    const key = `${material} ${part}`;
    if (!sorted.has(key)) sorted.set(key, { material, part, corners: [] });
    sorted.get(key).corners.push(i, i + 1, i + 2);
  }
  return [...sorted.values()].map(({ material, part, corners }) => {
    const geometry = new BufferGeometry();
    for (const [name, from] of [['position', position], ['normal', normal]]) {
      const to = new Float32Array(corners.length * 3);
      corners.forEach((vertex, i) => { to[i * 3] = from.getX(vertex); to[i * 3 + 1] = from.getY(vertex); to[i * 3 + 2] = from.getZ(vertex); });
      geometry.setAttribute(name, new BufferAttribute(to, 3));
    }
    // The first look keeps the source's name.
    const suffix = material === look && part === id ? '' : `_${material}${part === id ? '' : `_${part}`}`;
    const fitting = part === BAY_FITTINGS ? { group: 'Engine', kind: 'bay', label: 'Engine bay fittings' } : entry;
    return finish(geometry, mesh.name + suffix, material, fitting, part);
  });
}

/** Disc and hub, turning with the wheel. `scale` is the wheel's scale in the game; sizes are real metres, +x is outward. */
export function brakeDisc(scale) {
  const round = (radius, from, to, sides) => new CylinderGeometry(radius, radius, to - from, sides).rotateZ(Math.PI / 2).translate((from + to) / 2, 0, 0).toNonIndexed();
  const shapes = [round(0.15, -0.045, -0.021, 24), round(0.065, -0.052, 0.005, 12)], geometry = new BufferGeometry();
  for (const name of ['position', 'normal']) geometry.setAttribute(name, new BufferAttribute(Float32Array.from(shapes.flatMap(shape => [...shape.attributes[name].array])), 3));
  geometry.scale(...scale.map(value => 1 / value));
  return finish(geometry, 'brake_disc', 'alloy', { group: 'Wheel', kind: 'disc', label: 'Brake disc and hub' }, BRAKE_DISC);
}
