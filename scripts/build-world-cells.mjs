// Cut the road from Sempah round the loop and everything beside it into 192 m cells that load around the car.
// course.glb remains untouched. Run: node --experimental-strip-types scripts/build-world-cells.mjs [other output folder/]
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { createGlb, packGlb, readAccessor, readGlb, simplifyMesh } from './lib/glb.mjs';
import { splitAtlas } from './lib/textureTiers.mjs';
import { CELL_SIZE, cellKey } from '../components/game/world/cells.ts';
import { createYellowRumbleStrips, roadSurfaceHeightAt } from '../components/game/environment/track.ts';
import { buildResort } from './scenery/resort.mjs';
import { buildTowns } from './scenery/towns.mjs';
import { buildRouteRoadside, buildTollPlaza } from './scenery/climbRoadside.mjs';
import { CORES } from './scenery/edges.mjs';
import { readGround } from './climb/ground.mjs';
import { buildRoads, YELLOW_PAINT } from './climb/road.mjs';
import { outsideCarpark } from './climb/tunnels.mjs';
import { buildUnderpass } from './climb/underpass.mjs';

const input = 'public/maps/genting/blender/course.glb', output = process.argv[2] ?? 'public/maps/genting/world/';
// Roads, ground, roadside details and buildings are built by the climb and scenery scripts instead.
const REPLACED = /^(Detail_|building_|Landmark_|Pavement|Shoulder|Verge|Rail|CollisionRail|Curb|Edge|Center|Rumble)/;
// Closed, outward-facing geometry. Flat and the guardrails contain open or
// inward-facing sheets, so those stay double-sided.
const SINGLE_SIDED = ['Pavement', 'Terrain'];
const KERB_COLORS = { KerbLight: [0.62, 0.62, 0.57], KerbYellow: [0.7, 0.4, 0.02], KerbDark: [0.03, 0.032, 0.034] };
// The error is relative to a cell, so at most about 2 m. Locked borders keep neighbours at different detail joined.
const FAR_TERRAIN = { ratio: 0.25, error: 0.01, lockBorder: true };

const { gltf, views } = await readGlb(input);
const ground = await readGround(), roads = buildRoads(ground);
// Metres beside the climb's pavement that authored scenery keeps clear.
const CLEAR = 0.3;
const materialOf = p => gltf.materials[p.material];

/** Group of a drawn primitive: its node name in the cell, and a vertex colour if the group mixes colours. */
function drawnGroup(material) {
  const { baseColorTexture, baseColorFactor, metallicFactor = 1 } = material.pbrMetallicRoughness;
  if (baseColorTexture || metallicFactor > 0) return { name: `Mat_${material.name}` };
  return { name: 'Flat', color: baseColorFactor.slice(0, 3) };
}

class Part {
  positions = []; normals = []; uvs = []; colors = []; indices = [];
  data(collision = false, byteColors = false) {
    return { positions: Float32Array.from(this.positions), indices: Uint32Array.from(this.indices),
      ...(!collision && {
        normals: Float32Array.from(this.normals),
        ...(this.uvs.length && { uvs: Float32Array.from(this.uvs) }),
        ...(this.colors.length && { colors: byteColors ? Uint8Array.from(this.colors, c => Math.round(c / 257)) : Uint16Array.from(this.colors) }),
      }) };
  }
}
const cells = new Map();
function part(key, name) {
  if (!cells.has(key)) cells.set(key, new Map());
  const parts = cells.get(key);
  if (!parts.has(name)) parts.set(name, new Part());
  return parts.get(name);
}

function readPrimitive(node, p) {
  const matrix = new Matrix4().compose(new Vector3(...(node.translation ?? [0, 0, 0])),
    new Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new Vector3(...(node.scale ?? [1, 1, 1])));
  const read = name => p.attributes[name] === undefined ? null : readAccessor(gltf, views, p.attributes[name]);
  const mesh = { positions: read('POSITION'), normals: read('NORMAL'), uvs: read('TEXCOORD_0'), colors: read('COLOR_0'),
    indices: readAccessor(gltf, views, p.indices) };
  const v = new Vector3();
  for (let i = 0; i < mesh.positions.length; i += 3) {
    v.fromArray(mesh.positions, i).applyMatrix4(matrix).toArray(mesh.positions, i);
    // Dropping invisible precision makes the normals compress far better.
    v.fromArray(mesh.normals, i).transformDirection(matrix).multiplyScalar(1024).round().divideScalar(1024).toArray(mesh.normals, i);
  }
  return mesh;
}

/** Where many corners fall together, two triangles can end up back to back on the same three: neither is ground. */
export function withoutFolds(mesh) {
  const { indices } = mesh, spots = new Map(), names = [];
  for (let i = 0; i < indices.length; i += 3) { const name = Array.from(indices.subarray(i, i + 3), k => `${mesh.positions[k * 3]},${mesh.positions[k * 3 + 2]}`).sort().join('|'); names.push(name); spots.set(name, (spots.get(name) ?? 0) + 1); }
  return { ...mesh, indices: indices.filter((_, i) => spots.get(names[Math.floor(i / 3)]) === 1) };
}

/** The Papan Suhu and the front of Genting Grand reach a few metres into the next cells, which already draw nine meshes: that edge stays with the rest. */
const drawnIn = (x, z, name) => cellKey(name === 'Mat_Toll' && x >= 960 && x < 985 && z > -1600 && z < -1460 ? 959 : x, z);

/** Adds the triangles that nameOf accepts to the cells of their centroids. `color` is one RGB, or a function from a triangle's corners to one. */
function distribute(mesh, nameOf, color, withUvs, opened = 0) {
  const maps = new Map();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const corners = mesh.indices.subarray(t, t + 3), name = nameOf(corners);
    if (!name) continue;
    const flat = typeof color === 'function' ? color(corners) : color;
    const middle = axis => (mesh.positions[corners[0] * 3 + axis] + mesh.positions[corners[1] * 3 + axis] + mesh.positions[corners[2] * 3 + axis]) / 3;
    if (opened && ground.outsideClimb(middle(0), middle(2)) < opened) continue;
    const key = drawnIn(middle(0), middle(2), name), target = part(key, name), id = `${key}/${name}/${flat}`;
    if (!maps.has(id)) maps.set(id, new Map());
    const map = maps.get(id);
    for (const v of corners) {
      if (!map.has(v)) {
        map.set(v, target.positions.length / 3);
        target.positions.push(...mesh.positions.subarray(v * 3, v * 3 + 3));
        target.normals.push(...mesh.normals.subarray(v * 3, v * 3 + 3));
        if (withUvs) target.uvs.push(mesh.uvs[v * 2], mesh.uvs[v * 2 + 1]);
        const rgb = flat ?? (mesh.colors && mesh.colors.subarray(v * 3, v * 3 + 3));
        if (rgb) for (const c of rgb) target.colors.push(Math.round(c * 65535));
      }
      target.indices.push(map.get(v));
    }
  }
}

for (const node of gltf.nodes) for (const p of gltf.meshes[node.mesh].primitives) {
  if (REPLACED.test(node.name)) continue;
  const mesh = readPrimitive(node, p);
  if (node.name === 'Terrain') {
    let bottom = Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) bottom = Math.min(bottom, mesh.positions[i]);
    // The skirt and underside only close the collision mesh; every one touches the lowest level.
    const closing = corners => corners.some(v => mesh.positions[v * 3 + 1] === bottom);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      if (mesh.positions[i + 1] !== bottom) mesh.positions[i + 1] = ground.loopVertex(mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]);
    }
    distribute(mesh, corners => closing(corners) ? 'Skirt' : null);
    continue;
  }
  const { name, color } = drawnGroup(materialOf(p));
  distribute(mesh, () => name, color, name.startsWith('Mat_') && !!materialOf(p).pbrMetallicRoughness.baseColorTexture);
}

{
  const colorOf = name => gltf.materials.find(m => m.name === name).pbrMetallicRoughness.baseColorFactor.slice(0, 3);
  distribute(roads.Pavement, () => 'Pavement');
  distribute(roads.Verge, () => 'Mat_Verge');
  const rails = roads.Rail;
  const byWorkshop = corners => {
    const middle = axis => corners.reduce((sum, index) => sum + rails.positions[index * 3 + axis], 0) / 3;
    return /^4_-(8|9)$/.test(cellKey(middle(0), middle(2)));
  };
  distribute(rails, corners => byWorkshop(corners) ? 'Flat' : 'Mat_Galvanized steel', corners => byWorkshop(corners) ? colorOf('Galvanized steel') : null);
  distribute(roads.MedianRail, () => 'Mat_Galvanized steel');
  for (const name of ['Edge', 'Center']) distribute(roads[name], () => 'Flat', colorOf('White paint'));
  for (const [name, color] of Object.entries(KERB_COLORS)) distribute(roads[name], () => 'Flat', color);
  distribute(roads.KerbPlain, () => 'Flat', colorOf('Concrete'));
  distribute(roads.Yellow, () => 'Flat', YELLOW_PAINT);
  distribute(roads.Median, () => 'Flat', CORES.concrete);
  distribute(roads.MedianLight, () => 'Flat', colorOf('Hazard yellow'));
  distribute(roads.MedianDark, () => 'Flat', KERB_COLORS.KerbDark);
  distribute(roads.CollisionMedian, () => 'Col_Rail');
  distribute(roads.CollisionGround, () => 'Col_Shoulder');
  for (const name of ['Shoulder', 'Wall']) { distribute(roads[name], () => 'Flat', colorOf('Concrete')); distribute(roads[name], () => 'Col_Shoulder'); }
  distribute(roads.CollisionRail, () => 'Col_Rail');
  distribute(roads.Tunnel, () => 'Mat_Tunnel', undefined, true);
  distribute(roads.TunnelShell, () => 'Flat');
  distribute(roads.TunnelRoad, () => 'Col_Shoulder');
  distribute(roads.TunnelRoof, () => 'Col_Rail');
  const { built, turf } = buildUnderpass(ground);
  distribute(built, () => 'Flat');
  distribute(turf, () => 'Mat_Verge');
  const typed = ({ positions, normals, indices }) => ({ positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices) });
  for (const { mesh, far, corners } of ground.cells) for (const [name, part] of Object.entries({ Terrain_0: mesh, Terrain_far: far, Terrain_corners: corners })) distribute(outsideCarpark(part), () => name);
}

// Each bar is one flat quad across the lanes, so on a banked bend its middle would float over the road or sink into it.
{
  const bars = createYellowRumbleStrips().attributes.position.array, columns = 24, mesh = { positions: [], normals: [], indices: [] };
  for (let bar = 0; bar < bars.length; bar += 12) for (let i = 0; i <= columns; i++) for (const edge of [0, 3]) {
    const at = axis => bars[bar + edge + axis] + (bars[bar + edge + 6 + axis] - bars[bar + edge + axis]) * i / columns;
    const x = at(0), z = at(2), v = mesh.positions.length / 3;
    mesh.positions.push(x, roadSurfaceHeightAt(x, z) + 0.035, z);
    mesh.normals.push(0, 1, 0);
    if (i < columns && edge === 0) mesh.indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  }
  const yellow = gltf.materials.find(m => m.name === 'Hazard yellow').pbrMetallicRoughness.baseColorFactor.slice(0, 3);
  distribute({ positions: Float32Array.from(mesh.positions), normals: Float32Array.from(mesh.normals), indices: Uint32Array.from(mesh.indices) }, () => 'Flat', yellow);
}

const resort = await buildResort({ gltf, views, readPrimitive, heightAt: ground.heightAt });
const authored = [await buildRouteRoadside(ground), await buildTollPlaza(ground), resort, await buildTowns(ground, resort.material)];
const typed = mesh => ({ ...mesh, indices: Uint32Array.from(mesh.indices), positions: Float32Array.from(mesh.positions), normals: Float32Array.from(mesh.normals), ...(mesh.colors && { colors: Float32Array.from(mesh.colors) }) });
for (const { material, meshes, flat } of authored) {
  for (const mesh of meshes) distribute(typed(mesh), () => `Mat_${material.name}`, null, true, mesh.onRoad ? 0 : CLEAR);
  for (const { turf, onRoad } of meshes) if (turf) distribute(typed(turf), () => 'Mat_Verge', null, false, onRoad ? 0 : CLEAR);
  if (flat) distribute(typed(flat), () => 'Flat');
}
for (const { solid } of authored) if (solid) distribute(solid, () => 'Col_Rail');

/** Two terrain meshes as one, sharing the vertices where they meet. */
function join(a, b) {
  if (!b) return a;
  const at = (m, i) => `${m.positions[i * 3]},${m.positions[i * 3 + 1]},${m.positions[i * 3 + 2]}`, ids = new Map();
  const positions = [...a.positions], normals = [...a.normals], indices = [...a.indices];
  for (let i = 0; i < a.positions.length / 3; i++) ids.set(at(a, i), i);
  for (const i of b.indices) {
    const key = at(b, i);
    if (!ids.has(key)) {
      ids.set(key, positions.length / 3);
      positions.push(...b.positions.subarray(i * 3, i * 3 + 3));
      normals.push(...b.normals.subarray(i * 3, i * 3 + 3));
    }
    indices.push(ids.get(key));
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices) };
}
function withSkirt(near, skirt) {
  const both = new Part(), offset = near.positions.length / 3;
  both.positions = near.positions.concat(skirt.positions);
  both.indices = near.indices.concat(skirt.indices.map(i => i + offset));
  return both;
}

await fs.mkdir(output, { recursive: true });
for (const file of await fs.readdir(output)) if (/^cell_.*\.glb$/.test(file)) await fs.unlink(output + file);
const hash = crypto.createHash('sha1');
async function write(file, glb) {
  const bytes = packGlb(glb.gltf, glb.views);
  hash.update(bytes);
  await fs.writeFile(output + file, bytes);
  return bytes.length;
}

const used = new Map(), entries = [];
const totals = { near: 0, far: 0, bytes: 0, meshes: 0 };
for (const [key, parts] of [...cells].sort(([a], [b]) => a < b ? -1 : 1)) {
  const near = parts.get('Terrain_0'), far = join(withoutFolds(simplifyMesh(parts.get('Terrain_far').data(), FAR_TERRAIN)), parts.get('Terrain_corners')?.data()), skirt = parts.get('Skirt');
  ground.pressFar(far, key);
  const glb = createGlb(), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], ids = new Map();
  const add = (name, data) => {
    ids.set(name, glb.addMesh({ name, ...data }));
    glb.addNode({ name, mesh: ids.get(name) });
  };
  // A drawn surface that is also the exact collision surface is stored once.
  const share = (name, drawnName) => glb.addNode({ name, mesh: ids.get(drawnName) });
  const drawn = ['Pavement', ...[...parts.keys()].filter(n => n.startsWith('Mat_')).sort(), 'Flat'].filter(n => parts.has(n));
  add('Terrain_0', near.data()); add('Terrain_1', far);
  for (const name of drawn) {
    add(name, parts.get(name).data(false, name === 'Mat_Resort'));
    used.set(name.replace('Mat_', ''), parts.get(name));
  }
  if (parts.has('Pavement')) share('Col_Pavement', 'Pavement');
  if (parts.has('Col_Shoulder')) add('Col_Shoulder', parts.get('Col_Shoulder').data(true));
  if (parts.has('Col_Rail')) add('Col_Rail', parts.get('Col_Rail').data(true));
  if (skirt) add('Col_Terrain', withSkirt(near, skirt).data(true)); else share('Col_Terrain', 'Terrain_0');

  // The skirt is left out: its underside spans the whole map, far below the ground. Far terrain counts as it is drawn, pressed below the road.
  for (const [name, { positions }] of [...parts, ['Terrain_1', far]]) if (name !== 'Skirt') positions.forEach((value, i) => {
    min[i % 3] = Math.min(min[i % 3], value); max[i % 3] = Math.max(max[i % 3], value);
  });
  const [x, z] = key.split('_').map(Number), file = `cell_${key}.glb`;
  const bytes = await write(file, glb.build());
  entries.push({ key, x, z, file, bytes, bounds: { min, max } });
  totals.near += near.indices.length / 3; totals.far += far.indices.length / 3; totals.bytes += bytes;
  totals.meshes = Math.max(totals.meshes, drawn.length + 2);
}
used.set('Terrain', cells.values().next().value.get('Terrain_0'));

// GLTFLoader only creates materials that a mesh uses, so each gets one small triangle.
const library = createGlb(), sources = { Terrain: 'Mountain moss', Verge: 'Forest floor' };
const made = new Map(authored.map(({ material }) => [material.name, material]));
/** A library material around one picture. */
function addTextured({ name, texture, mimeType, roughness }) {
  const source = {
    materials: [{ name, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: roughness } }],
    textures: [{ sampler: 0, ...(mimeType === 'image/webp' ? { extensions: { EXT_texture_webp: { source: 0 } } } : { source: 0 }) }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ bufferView: 0, mimeType }],
  };
  return library.copyMaterials(source, [texture]).get(name);
}
const renamed = new Map();
for (const name of [...used.keys()].sort()) {
  const material = made.has(name) ? addTextured(made.get(name)) : ['Flat', 'Pavement', 'Tunnel'].includes(name)
    ? library.addMaterial({ pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.85 } })
    : library.copyMaterials(gltf, views, [sources[name] ?? name]).get(sources[name] ?? name);
  renamed.set(material, name);
  const { uvs, colors } = used.get(name);
  library.addNode({ name, mesh: library.addMesh({ name, material, positions: [0, 0, 0, 0, 0, 1, 1, 0, 0], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0],
    ...(uvs.length && { uvs: [0, 0, 0, 1, 1, 0] }), ...(colors.length && { colors: new Uint16Array(9).fill(65535) }), indices: [0, 1, 2] }) });
}
const built = library.build();
for (const [id, name] of renamed) Object.assign(built.gltf.materials[id], { name, doubleSided: made.get(name)?.doubleSided ?? !SINGLE_SIDED.includes(name) });
for (const [index, image] of (built.gltf.images ?? []).entries()) {
  await splitAtlas(output, `atlas-${index}`, image, built.views, 4);
}
const materialBytes = await write('materials.glb', built);

await fs.writeFile(output + 'manifest.json', JSON.stringify({ version: 1, revision: hash.digest('hex').slice(0, 12), cellSize: CELL_SIZE, cells: entries }));
console.log(`${entries.length} cells, ${(totals.bytes / 1e6).toFixed(2)} MB; largest ${Math.max(...entries.map(e => e.bytes))} bytes; materials ${materialBytes} bytes`);
console.log(`Terrain ${totals.near} -> ${totals.far} triangles (${(100 * totals.far / totals.near).toFixed(1)}%); at most ${totals.meshes} drawn meshes per cell`);
