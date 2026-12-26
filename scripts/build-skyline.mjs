// Derive the distant model of the resort's tall blocks from their real geometry, for the horizon mesh.
// Run after changing scripts/scenery/resort.mjs: node --experimental-strip-types scripts/build-skyline.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Color, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';
import { airAt, createAir, GROUND_LIGHT, SKY_LIGHT, SUN_DIRECTION } from '../components/game/graphics/lightingSettings.ts';
import { SKYLINE_STEP } from '../components/game/graphics/skyline.ts';
import { readGround } from './climb/ground.mjs';
import { readAccessor, readGlb } from './lib/glb.mjs';
import { buildResort, inside } from './scenery/resort.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUTPUT = path.join(root, 'public/maps/genting/scenery/skyline.bin');

// Blocks whose roof stands at least this far above the ground.
export const TALL = 30;
const PARAPET = 0.8;
// Roof structures at least this large and high are part of the silhouette.
const ROOFTOP = { area: 200, rise: 2.5 };
// Metres an outline may move, and the difference between two display colours (0-1) that counts as the same.
const STRAIGHT = 1.5, SAME = 0.12;
const ROUND = { Landmark_GentingGrand_Crown: { sides: 10, slices: 4 }, Landmark_ChinSwee_Pagoda: { sides: 8, slices: 4 } };

export async function readResort() {
  const { gltf, views } = await readGlb(path.join(root, 'public/maps/genting/blender/course.glb'));
  const readPrimitive = (node, p) => {
    const matrix = new Matrix4().compose(new Vector3(...(node.translation ?? [0, 0, 0])), new Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new Vector3(...(node.scale ?? [1, 1, 1])));
    const read = name => p.attributes[name] === undefined ? null : readAccessor(gltf, views, p.attributes[name]);
    const mesh = { positions: read('POSITION'), normals: read('NORMAL'), indices: readAccessor(gltf, views, p.indices) }, v = new Vector3();
    for (let i = 0; i < mesh.positions.length; i += 3) v.fromArray(mesh.positions, i).applyMatrix4(matrix).toArray(mesh.positions, i);
    return mesh;
  };
  return buildResort({ gltf, views, readPrimitive });
}

/** Triangles of a mesh with corners, unit normal, area, middle and mean albedo from the atlas. */
function facesOf({ positions: p, uvs, colors, indices }, atlas) {
  const faces = [];
  for (let t = 0; t < indices.length; t += 3) {
    const ids = [...indices.subarray(t, t + 3)], corners = ids.map(i => new Vector3().fromArray(p, i * 3));
    const normal = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])), area = normal.length() / 2;
    if (area < 1e-4) continue;
    const color = [0, 0, 0], steps = 8;
    let samples = 0;
    for (let i = 0; i < steps; i++) for (let j = 0; i + j < steps; j++) {
      const b = (i + 1 / 3) / steps, c = (j + 1 / 3) / steps, weights = [1 - b - c, b, c];
      const [u, v] = [0, 1].map(k => ids.reduce((sum, id, n) => sum + uvs[id * 2 + k] * weights[n], 0));
      const texel = (Math.min(atlas.height - 1, Math.floor(v * atlas.height)) * atlas.width + Math.min(atlas.width - 1, Math.floor(u * atlas.width))) * 3;
      for (let k = 0; k < 3; k++) color[k] += atlas.linear[atlas.pixels[texel + k]] * ids.reduce((sum, id, n) => sum + colors[id * 3 + k] * weights[n], 0);
      samples++;
    }
    faces.push({ corners, normal: normal.normalize(), area, color: color.map(v => v / samples), middle: corners[0].clone().add(corners[1]).add(corners[2]).divideScalar(3) });
  }
  return faces;
}

function mean(faces) {
  let total = 0;
  const color = [0, 0, 0];
  for (const face of faces) { total += face.area; face.color.forEach((v, k) => { color[k] += v * face.area; }); }
  return total ? color.map(v => v / total) : null;
}

/** Upward faces grouped by their exact height, largest group first. */
function levelsOf(faces) {
  const levels = new Map();
  for (const face of faces) {
    const [a, b, c] = face.corners;
    if (face.normal.y < 0.999 || a.y !== b.y || a.y !== c.y) continue;
    if (!levels.has(a.y)) levels.set(a.y, { y: a.y, faces: [], area: 0 });
    const level = levels.get(a.y);
    level.faces.push(face);
    level.area += face.area;
  }
  return [...levels.values()].sort((a, b) => b.area - a.area);
}

/** Closed outlines of a level, running so that the outside of the edge a to b is on the side of (-dz, dx). */
function loopsOf({ faces }) {
  const key = p => `${p.x},${p.z}`, edges = new Map(), next = new Map(), loops = [];
  for (const { corners } of faces) corners.forEach((a, i) => { const b = corners[(i + 1) % 3]; edges.set(`${key(a)}>${key(b)}`, [a, b]); });
  for (const [a, b] of edges.values()) if (!edges.has(`${key(b)}>${key(a)}`)) next.set(key(a), [...next.get(key(a)) ?? [], [a, b]]);
  for (const starts of next.values()) while (starts.length) {
    const loop = [];
    for (let edge = starts.pop(); edge; edge = next.get(key(edge[1]))?.pop()) loop.push(edge[0]);
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

class Model {
  positions = []; colors = []; triangles = []; blocks = [];
  constructor() {
    const { sun, fill, sunColor } = airAt(450, 1800, createAir());
    Object.assign(this, { sun: sunColor.clone().multiplyScalar(sun), sky: new Color(SKY_LIGHT).multiplyScalar(fill), ground: new Color(GROUND_LIGHT).multiplyScalar(fill) });
  }
  /** The colour a lit surface has on screen, as the game's ACES tone mapping makes it. */
  shade(albedo, normal) {
    const light = this.ground.clone().lerp(this.sky, normal.y / 2 + 0.5).add(this.sun.clone().multiplyScalar(Math.max(0, normal.dot(SUN_DIRECTION))));
    return aces(albedo.map((v, k) => v * light.toArray()[k] / Math.PI)).map(v => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
  }
  polygon(corners, albedo) {
    const [a, b, c] = corners, color = this.shade(albedo, b.clone().sub(a).cross(c.clone().sub(a)).normalize()), first = this.positions.length / 3;
    for (const p of corners) {
      this.positions.push(...p.toArray().map(v => Math.round(v / SKYLINE_STEP)));
      this.colors.push(...color);
    }
    for (let i = 2; i < corners.length; i++) this.triangles.push(first, first + i - 1, first + i);
  }
}

function aces(color) {
  const [r, g, b] = color.map(v => v / 0.6);
  const fitted = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b]
    .map(v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
  return [1.60475 * fitted[0] - 0.53108 * fitted[1] - 0.07367 * fitted[2], -0.10208 * fitted[0] + 1.10813 * fitted[1] - 0.00605 * fitted[2],
    -0.00327 * fitted[0] - 0.07276 * fitted[1] + 1.07602 * fitted[2]].map(v => Math.min(1, Math.max(0, v)));
}

/** The faces of the wall that stands on the outline edge from a to b. */
function wallOn(faces, a, b, y) {
  const along = b.clone().sub(a).setY(0), length = along.length();
  along.divideScalar(length);
  const out = new Vector3(-along.z, 0, along.x), offset = new Vector3();
  return faces.filter(({ normal, middle }) => {
    offset.copy(middle).sub(a);
    const t = offset.dot(along);
    return normal.dot(out) > 0.95 && Math.abs(offset.dot(out)) < 0.6 && t > 0 && t < length && middle.y < y;
  });
}

const differ = (a, b) => Math.max(...a.map((v, k) => Math.abs(v ** (1 / 2.2) - b[k] ** (1 / 2.2)))) > SAME;

/** Joins neighbouring edges that are nearly straight and have the same colour. */
function simplify(loop, faces, y) {
  const edges = loop.map((a, i) => ({ a, dropped: [], wall: wallOn(faces, a, loop[(i + 1) % loop.length], y) }));
  const line = new Vector3(), offset = new Vector3();
  const away = (p, a, b) => { line.copy(b).sub(a).normalize(); offset.copy(p).sub(a); return offset.addScaledVector(line, -offset.dot(line)).length(); };
  for (let joined = true; joined && edges.length > 3;) {
    joined = false;
    for (let i = 0; i < edges.length && edges.length > 3; i++) {
      const k = (i + 1) % edges.length, one = edges[i], two = edges[k], end = edges[(k + 1) % edges.length].a, dropped = [...one.dropped, two.a, ...two.dropped];
      if (dropped.some(p => away(p, one.a, end) > STRAIGHT)) continue;
      const colors = [one, two].map(({ wall }) => mean(wall));
      if (colors[0] && colors[1] ? differ(...colors) : colors[0] !== colors[1]) continue;
      one.dropped = dropped;
      one.wall = one.wall.concat(two.wall);
      edges.splice(k, 1);
      joined = true;
    }
  }
  return edges;
}

/** Splits a wall where a differently coloured podium ends. */
function podiumOf(wall, low, top) {
  let best = null;
  for (let cut = low + 6; cut < low + (top - low) * 0.6; cut += 3) {
    const parts = [wall.filter(face => face.middle.y < cut), wall.filter(face => face.middle.y >= cut)], colors = parts.map(mean);
    if (!colors[0] || !colors[1] || !differ(...colors)) continue;
    const contrast = Math.hypot(...colors[0].map((v, k) => v ** (1 / 2.2) - colors[1][k] ** (1 / 2.2))) * Math.sqrt((cut - low) * (top - cut));
    if (!best || contrast > best.contrast) best = { cut, colors, contrast };
  }
  return best;
}

/** First World's painted front: heights where it is cut, so that its bands of colour show from afar. */
const PAINTED = /^Landmark_FirstWorld/, BANDS = 5;

/** Extrudes a flat level down to where its own walls end, or to `floor`. */
function extrude(model, faces, level, floor = -Infinity, smallest = 0, painted = false) {
  const top = level.y + (floor === -Infinity ? PARAPET : 0), outers = [], holes = [];
  for (const loop of loopsOf(level)) {
    if (Math.abs(ShapeUtils.area(loop.map(p => ({ x: p.x, y: p.z })))) < smallest) continue;
    const edges = simplify(loop, faces, level.y), points = edges.map(({ a }) => new Vector2(a.x, a.z));
    (ShapeUtils.area(points) < 0 ? outers : holes).push(points);
    edges.forEach(({ a, wall }, i) => {
      // Without a wall of its own, a neighbouring block stands there.
      if (!wall.length) return;
      const b = edges[(i + 1) % edges.length].a, low = Math.max(floor, Math.min(...wall.flatMap(face => face.corners.map(p => p.y))));
      const side = (y0, y1, color) => model.polygon([a.clone().setY(y0), b.clone().setY(y0), b.clone().setY(y1), a.clone().setY(y1)], color);
      if (painted) {
        const front = wall.filter(face => face.area > 1.5), cuts = Array.from({ length: BANDS + 1 }, (_, k) => low + (top - low) * k / BANDS), length = Math.hypot(b.x - a.x, b.z - a.z), parts = Math.max(1, Math.round(length / 14)), point = t => a.clone().lerp(b, t);
        for (let part = 0; part < parts; part++) for (let k = 0; k < BANDS; k++) {
          const p = point(part / parts), q = point((part + 1) / parts), middle = p.clone().add(q).divideScalar(2);
          const near = front.filter(face => Math.hypot(face.middle.x - middle.x, face.middle.z - middle.z) < length / parts / 2 + 1 && face.middle.y >= cuts[k] && face.middle.y < cuts[k + 1]);
          model.polygon([p.clone().setY(cuts[k]), q.clone().setY(cuts[k]), q.clone().setY(cuts[k + 1]), p.clone().setY(cuts[k + 1])], mean(near) ?? mean(front) ?? mean(wall));
        }
        return;
      }
      const podium = top - low > 60 ? podiumOf(wall, low, top) : null;
      if (podium) { side(low, podium.cut, podium.colors[0]); side(podium.cut, top, podium.colors[1]); } else side(low, top, mean(wall));
    });
  }
  const color = mean(level.faces);
  for (const outer of outers) {
    const own = holes.filter(hole => outers.length === 1 || inside([hole[0].x, hole[0].y], outer.map(p => [p.x, p.y]))), points = [outer, ...own].flat();
    for (const face of ShapeUtils.triangulateShape(outer, own)) {
      const corners = face.map(i => new Vector3(points[i].x, top, points[i].y));
      const up = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])).y > 0;
      model.polygon(up ? corners : corners.reverse(), color);
    }
  }
}

/** A round landmark as stacked rings, each as wide as the landmark is on average over its height. */
function turn(model, faces, { sides, slices }) {
  const points = faces.flatMap(face => face.corners), range = k => [Math.min(...points.map(p => p.getComponent(k))), Math.max(...points.map(p => p.getComponent(k)))];
  const [[x0, x1], [low, top], [z0, z1]] = [0, 1, 2].map(range), x = (x0 + x1) / 2, z = (z0 + z1) / 2, step = (top - low) / slices;
  const widest = Array.from({ length: slices * 8 }, (_, i) => {
    const y = low + (i + 0.5) * step / 8;
    let radius = 0;
    for (const { corners } of faces) corners.forEach((a, k) => {
      const b = corners[(k + 1) % 3], t = (y - a.y) / (b.y - a.y);
      if (t >= 0 && t <= 1) radius = Math.max(radius, Math.hypot(a.x + (b.x - a.x) * t - x, a.z + (b.z - a.z) * t - z));
    });
    return radius;
  });
  const at = (radius, i, y) => new Vector3(x + Math.cos(i / sides * 2 * Math.PI) * radius, y, z + Math.sin(i / sides * 2 * Math.PI) * radius);
  for (let s = 0; s < slices; s++) {
    const y0 = low + s * step, y1 = y0 + step, radius = widest.slice(s * 8, s * 8 + 8).reduce((sum, r) => sum + r, 0) / 8;
    const color = mean(faces.filter(({ middle, normal }) => middle.y >= y0 && middle.y <= y1 && normal.x * (middle.x - x) + normal.z * (middle.z - z) > 0));
    for (let i = 0; i < sides; i++) model.polygon([at(radius, i + 1, y0), at(radius, i, y0), at(radius, i, y1), at(radius, i + 1, y1)], color);
    model.polygon(Array.from({ length: sides }, (_, i) => at(radius, -i, y1)), color);
  }
}

export async function buildSkyline({ material, meshes }, heightAt) {
  const { data: pixels, info } = await sharp(material.texture).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const linear = Array.from({ length: 256 }, (_, i) => new Color().setRGB(i / 255, 0, 0, 'srgb').r);
  const atlas = { pixels, linear, width: info.width, height: info.height }, model = new Model();
  for (const mesh of meshes) {
    const round = ROUND[mesh.name];
    let top = -Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) top = Math.max(top, mesh.positions[i]);
    if (!round && top - heightAt(mesh.positions[0], mesh.positions[2]) < TALL) continue;
    const faces = facesOf(mesh, atlas), first = model.triangles.length / 3;
    if (round) turn(model, faces, round);
    else {
      const levels = levelsOf(faces), main = levels[0];
      if (!main || main.y - heightAt(main.faces[0].middle.x, main.faces[0].middle.z) < TALL) continue;
      extrude(model, faces, main, -Infinity, 0, PAINTED.test(mesh.name));
      for (const level of levels) if (level.area >= ROOFTOP.area && level.y > main.y + ROOFTOP.rise) extrude(model, faces, level, main.y, ROOFTOP.area);
    }
    model.blocks.push({ name: mesh.name, first, count: model.triangles.length / 3 - first });
  }
  return model;
}

/** The layout is described at decodeSkyline in skyline.ts. */
export function encodeSkyline({ positions, colors, triangles }) {
  return Buffer.concat([Uint32Array.of(positions.length / 3, triangles.length / 3), Int16Array.from(positions), Uint16Array.from(triangles), Uint8Array.from(colors)]
    .map(({ buffer }) => Buffer.from(buffer)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const model = await buildSkyline(await readResort(), (await readGround()).heightAt), bytes = encodeSkyline(model);
  await fs.writeFile(OUTPUT, bytes);
  console.log(`${model.blocks.length} blocks, ${model.positions.length / 3} points, ${model.triangles.length / 3} triangles, ${bytes.length} bytes`);
}
