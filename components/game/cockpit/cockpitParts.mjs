// What each part of the Silvia kit is once one sits inside it: its material, its place on the texture and how much light reaches it.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Ray, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { partId } from '../models/silviaParts.mjs';

/** Names that CockpitModel.tsx gives their textures. */
export const LOOKS = {
  dash: 'Cockpit soft plastic', panel: 'Cockpit hard plastic', black: 'Cockpit black plastic', leather: 'Cockpit leather', fabric: 'Cockpit fabric',
  carpet: 'Cockpit carpet', lining: 'Cockpit headlining', metal: 'Cockpit metal', mirror: 'Cockpit mirror', glass: 'Cockpit glass', lamps: 'Cockpit dial base', print: 'Cockpit button print', pale: 'Cockpit pale plastic', crimson: 'Cockpit red fabric', gloss: 'Cockpit gloss black', red: 'Cockpit red trim',
};
/** As in silviaParts.mjs: the wheel lies flat round its own middle in the kit. */
export const WHEEL_PLACE = new Matrix4().makeTranslation(-0.371, 0.805, 0.128).multiply(new Matrix4().makeRotationX(-1.318));
const WHEEL = new Set([46, 61]);

/** The glass of a door mirror is one piece with its housing, but lies 1.5 cm deeper than the rim. */
const isDoorGlass = ({ x, y, z }, normal) => {
  const aside = Math.abs(x) - 0.814;
  return Math.abs(normal.z) > 0.8 && aside > 0.008 && aside < 0.143 && y > 0.893 && y < 1.005 && z < 0.389 && z + 0.35 * aside > (x > 0 ? 0.38 : 0.375); // The kit's sides differ by 5 mm.
};

/** The look of a triangle, or null to leave it out. */
function lookOf(id, name, { center, normal, piece: { min, max, count } }) {
  switch (id) {
    // Each pane has two sides. The outer one is enough, and it is where the rain lies.
    case 0: return /tint/.test(name) && normal.y > 0 ? 'glass' : null;
    case 236: case 238: return /tint/.test(name) && normal.x * center.x > 0 ? 'glass' : null;
    case 46: return /chrome/.test(name) ? 'metal' : /knopki/.test(name) ? 'print' : count < 100 ? 'metal' : 'leather';
    case 61: return 'print';
    case 83: return count < 200 ? 'metal' : 'leather';
    case 84: return 'black';
    case 85: case 86: return 'metal';
    case 87: case 89: case 91: return 'fabric';
    case 110: return 'leather';
    case 117: return null; // The screen is made by the game.
    case 119: return normal.z > 0.9 && count === 26 ? 'mirror' : 'black'; // The kit has it inside out: its glass faces forward.
    case 120: case 122: return Math.abs(center.x) < 0.76 ? 'black' : isDoorGlass(center, normal) ? 'mirror' : null; // The foot of the door mirrors, and their glass
    case 152: return min.y > 1.2 || (center.y > 1 && count > 1000) ? 'lining' : max.y < 0.4 || (max.y < 0.7 && count > 300) ? 'carpet' : 'panel';
    case 210: case 246: return 'lamps';
    case 233: case 244: case 245: return 'print';
    case 234: case 235: return /chrome/.test(name) && count < 200 && Math.abs(center.x) < 0.7 && center.y > 0.68 ? 'metal' : center.y > 0.62 && center.y < 0.84 ? 'fabric' : 'panel';
    case 243: return 'dash';
    case 248: return 'black';
    case 250:
      if (/parkingbrake/.test(name)) return null;
      if (/black/.test(name)) return 'black';
      // The console and the lower half are of a harder plastic than the top.
      if (min.y > 0.77 && max.y < 0.86 && max.z < 0.32 && count > 150) return 'black'; // Vents
      return count > 1000 ? 'panel' : center.y > 0.86 ? 'dash' : 'black';
    case 282: return /black/.test(name) && center.z > 0.45 && center.z < 1.1 && center.y > 0.8 ? 'black' : null; // Wipers and the seal of the windscreen
    default: return null;
  }
}

const cornerKey = (position, i) => `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;

/** The source as loose triangles in the car's space: metres, y up, nose at +z. */
function loose(mesh) {
  const source = new BufferGeometry();
  for (const name of ['position', 'normal']) source.setAttribute(name, mesh.geometry.attributes[name].clone());
  source.setIndex(mesh.geometry.index);
  return source.rotateX(-Math.PI / 2).toNonIndexed();
}

/** For each triangle, the connected piece it is in. */
function piecesOf(position) {
  const parent = new Map(), pieces = new Map(), point = new Vector3(), first = [];
  const find = key => { while (parent.get(key) !== key) { parent.set(key, parent.get(parent.get(key))); key = parent.get(key); } return key; };
  for (let i = 0; i < position.count; i += 3) {
    const keys = [0, 1, 2].map(k => cornerKey(position, i + k));
    for (const key of keys) if (!parent.has(key)) parent.set(key, key);
    parent.set(find(keys[1]), find(keys[0]));
    parent.set(find(keys[2]), find(keys[0]));
    first.push(keys[0]);
  }
  return first.map((key, t) => {
    const root = find(key);
    if (!pieces.has(root)) pieces.set(root, { count: 0, min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) });
    const piece = pieces.get(root);
    piece.count++;
    for (let k = 0; k < 3; k++) { point.fromBufferAttribute(position, t * 3 + k); piece.min.min(point); piece.max.max(point); }
    return piece;
  });
}

/** Sorts the triangles of a source mesh by look: { look: { position, normal, uv } }. Textures are laid on from the side that a triangle faces most, in metres. */
function sortMesh(mesh, into) {
  const id = partId(mesh), { position, normal } = loose(mesh).attributes, pieces = piecesOf(position);
  const center = new Vector3(), facing = new Vector3(), corner = new Vector3(), edge = new Vector3();
  for (let i = 0; i < position.count; i += 3) {
    center.set(0, 0, 0);
    for (let k = 0; k < 3; k++) center.add(corner.fromBufferAttribute(position, i + k));
    edge.fromBufferAttribute(position, i);
    facing.fromBufferAttribute(position, i + 1).sub(edge).cross(corner.fromBufferAttribute(position, i + 2).sub(edge));
    if (facing.lengthSq() < 1e-16) continue;
    const look = lookOf(id, mesh.name, { center: center.divideScalar(3), normal: facing.normalize(), piece: pieces[i / 3] });
    if (!look) continue;
    const to = into[look] ??= { position: [], normal: [], uv: [] };
    const side = ['x', 'y', 'z'].reduce((most, axis) => Math.abs(facing[axis]) > Math.abs(facing[most]) ? axis : most);
    for (let k = 0; k < 3; k++) {
      corner.fromBufferAttribute(position, i + k);
      to.position.push(corner.x, corner.y, corner.z);
      to.uv.push(...(side === 'x' ? [corner.z, corner.y] : side === 'y' ? [corner.x, corner.z] : [corner.x, corner.y]));
      corner.fromBufferAttribute(normal, i + k).normalize();
      to.normal.push(corner.x, corner.y, corner.z);
    }
  }
}

export function geometryOf({ position, normal, uv }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return mergeVertices(geometry, 1e-5);
}

/** Directions spread evenly over half a ball, more of them straight up, as light counts. */
const RAYS = Array.from({ length: 96 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 96), a = i * 2.399963;
  return new Vector3(Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r * r));
});
/** Metres beyond which something takes no more light away, and how dark the deepest corner is. */
const REACH = 0.9, DARKEST = 0.25;

/** Writes into the colours how open each corner is to the cabin and the windows. `place` is where the mesh stands. */
export function shade(geometry, blockers, place) {
  const { position, normal } = geometry.attributes, colors = new Uint8Array(position.count * 4).fill(255);
  const from = new Vector3(), facing = new Vector3(), turn = new Quaternion(), ray = new Ray(), up = new Vector3(0, 0, 1), middle = new Vector3(-0.1, 0.85, -0.3);
  for (let i = 0; i < position.count; i++) {
    from.fromBufferAttribute(position, i);
    facing.fromBufferAttribute(normal, i);
    if (place) { from.applyMatrix4(place); facing.transformDirection(place); }
    // Some parts of the kit are inside out. One sits in the middle and sees the side that faces there.
    if (facing.dot(middle.clone().sub(from)) < 0 && Math.abs(facing.dot(middle.clone().sub(from).normalize())) > 0.25) facing.negate();
    turn.setFromUnitVectors(up, facing);
    ray.origin.copy(from).addScaledVector(facing, 0.004);
    let open = 0;
    for (const way of RAYS) {
      ray.direction.copy(way).applyQuaternion(turn);
      const hit = blockers.raycastFirst(ray, DoubleSide);
      open += hit && hit.distance < REACH ? (hit.distance / REACH) ** 0.8 : 1;
    }
    colors.fill(Math.round(255 * (DARKEST + (1 - DARKEST) * (open / RAYS.length) ** 1.15)), i * 4, i * 4 + 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 4, true));
}

/** Middle, radius and facing of a flat round piece. */
export function discOf(points) {
  const middle = new Vector3(), low = new Vector3(Infinity, Infinity, Infinity), high = low.clone().negate();
  for (const point of points) { low.min(point); high.max(point); }
  middle.addVectors(low, high).divideScalar(2);
  const top = points.reduce((a, b) => b.y > a.y ? b : a), up = top.clone().sub(middle).setX(0).normalize();
  const toDriver = new Vector3(-1, 0, 0).cross(up).normalize();
  return { middle, up, toDriver, width: high.x - low.x, height: 2 * top.distanceTo(middle) };
}
/** A node whose +z faces the driver and whose +x is to their right. */
export function anchor(name, { middle, up, toDriver }, extras) {
  const node = new Object3D();
  node.name = name;
  node.userData = extras;
  new Matrix4().makeBasis(new Vector3().crossVectors(up, toDriver), up, toDriver).setPosition(middle.clone().addScaledVector(toDriver, 0.0012)).decompose(node.position, node.quaternion, node.scale);
  return node;
}
function piecePoints(mesh) {
  const { position } = loose(mesh).attributes, groups = new Map();
  piecesOf(position).forEach((piece, t) => {
    if (!groups.has(piece)) groups.set(piece, []);
    for (let k = 0; k < 3; k++) groups.get(piece).push(new Vector3().fromBufferAttribute(position, t * 3 + k));
  });
  return [...groups.values()];
}

/** The whole interior, from every mesh of the kit. */
export function buildCockpit(meshes) {
  const room = {}, wheel = {}, root = new Group(), turning = new Group();
  for (const mesh of meshes) sortMesh(mesh, WHEEL.has(partId(mesh)) ? wheel : room);
  root.name = 'Cockpit';
  turning.name = 'SteeringWheel';
  WHEEL_PLACE.decompose(turning.position, turning.quaternion, turning.scale);
  root.add(turning);

  // What takes the light away: the interior without its glass, and the body round it.
  const solid = [];
  for (const [look, { position }] of Object.entries(room)) if (look !== 'glass') for (const value of position) solid.push(value);
  for (const mesh of meshes) if ([104, 282, 240, 241].includes(partId(mesh))) for (const value of loose(mesh).attributes.position.array) solid.push(value);
  const blockers = new BufferGeometry();
  blockers.setAttribute('position', new BufferAttribute(new Float32Array(solid), 3));
  const tree = new MeshBVH(blockers);

  for (const [parts, parent, place] of [[room, root, null], [wheel, turning, WHEEL_PLACE]]) for (const [look, corners] of Object.entries(parts)) {
    const geometry = geometryOf(corners);
    if (look !== 'glass') shade(geometry, tree, place);
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: LOOKS[look], side: DoubleSide, vertexColors: look !== 'glass' }));
    mesh.name = LOOKS[look];
    parent.add(mesh);
  }

  const part = id => meshes.find(mesh => partId(mesh) === id);
  // From the driver's left to right: +x is left.
  const dials = piecePoints(part(210)).map(discOf).sort((a, b) => b.middle.x - a.middle.x);
  ['Speed', 'Revs', 'Fuel'].forEach((name, i) => root.add(anchor(`Dial${name}`, dials[i], { radius: Math.min(dials[i].width, dials[i].height) / 2 })));
  const boost = discOf(piecePoints(part(246)).flat());
  root.add(anchor('DialBoost', boost, { radius: Math.min(boost.width, boost.height) / 2 }));
  const screen = discOf(piecePoints(part(117)).flat());
  root.add(anchor('Screen', screen, { width: screen.width, height: screen.height }));
  return root;
}
