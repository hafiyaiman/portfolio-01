// Authors the highland rainforest plants: node --experimental-strip-types scripts/build-rainforest.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Color, IcosahedronGeometry, Vector3 } from 'three';
import { createGlb, writeGlb } from './lib/glb.mjs';
import { splitAtlas } from './lib/textureTiers.mjs';

const OUTPUT = 'public/maps/genting/scenery/rainforest.glb';
const SIZE = 1024;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (low, high, x) => { const t = clamp((x - low) / (high - low)); return t * t * (3 - 2 * t); };
const linear = hex => new Color(hex);
const mix = (a, b, t) => a.clone().lerp(b, clamp(t));

function randomFrom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.between = (low, high) => lerp(low, high, next());
  return next;
}

// ---------------------------------------------------------------- Texture

/** Atlas areas in pixels: x, y, width, height and the inset that keeps opaque areas from bleeding. */
export const AREAS = {
  foliage: [0, 0, 512, 512, 16],
  sprig0: [512, 0, 256, 256, 0], sprig1: [768, 0, 256, 256, 0], sprig2: [512, 256, 256, 256, 0], sprig3: [768, 256, 256, 256, 0],
  bark: [0, 512, 256, 512, 16],
  banana: [256, 512, 256, 512, 0],
  frond: [512, 512, 192, 512, 0],
  conifer: [704, 512, 192, 512, 0],
  grass: [896, 512, 128, 256, 0],
  ginger: [896, 768, 128, 256, 0],
};

/** Paints one area at twice its size; positions are in atlas pixels from its top left corner. */
class Painter {
  constructor([, , width, height], margin = 9) {
    Object.assign(this, { width, height, margin, w: width * 2, h: height * 2 });
    this.rgb = new Float32Array(this.w * this.h * 3);
    this.alpha = new Uint8Array(this.w * this.h);
  }
  fill(shade) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.put(x, y, shade(x / 2, y / 2));
  }
  put(x, y, [r, g, b]) {
    this.rgb.set([r, g, b], (y * this.w + x) * 3);
    this.alpha[y * this.w + x] = 1;
  }
  /** One leaf from (x, y) towards angle. outline(s) is the half width 0-1 at s along the leaf. */
  leaf({ x, y, angle, length, width, tone = 1, warm = 0, wrap = false, vein = 0.2, outline = s => Math.sin(Math.PI * s ** 0.8) ** 0.8, detail }) {
    const dx = Math.cos(angle), dy = -Math.sin(angle), reach = length + width;
    for (let py = Math.floor((y - reach) * 2); py <= (y + reach) * 2; py++) for (let px = Math.floor((x - reach) * 2); px <= (x + reach) * 2; px++) {
      const rx = px / 2 - x, ry = py / 2 - y;
      const s = (rx * dx + ry * dy) / length;
      if (s <= 0 || s >= 1) continue;
      const half = outline(s) * width / 2, across = -rx * dy + ry * dx;
      if (Math.abs(across) > half) continue;
      const t = across / half;
      const m = this.margin * 2;
      if (!wrap && (px < m || py < m || px >= this.w - m || py >= this.h - m)) continue;
      let shade = tone * (t > 0 ? 1.08 : 0.88) * (0.8 + 0.3 * s) * (1 - 0.22 * t ** 4);
      if (Math.abs(across) < Math.max(0.7, width * 0.035)) shade *= 1 + vein;
      if (detail) shade *= detail(s, t);
      this.put((px + this.w * 2) % this.w, (py + this.h * 2) % this.h, [shade * (0.86 + warm), shade * (1 + warm * 0.25), shade * (0.72 - warm * 0.5)]);
    }
  }
}

function rosette(paint, random, { x, y, leaves, length, slim, tone, warm, wrap }) {
  const turn = random() * 7;
  for (let k = 0; k < leaves; k++) {
    const size = length * random.between(0.65, 1.15);
    paint.leaf({ x: x + random.between(-0.3, 0.3) * length, y: y + random.between(-0.3, 0.3) * length, angle: turn + k * 2.399963, length: size, width: size * slim, tone: tone * random.between(0.72, 1.22), warm, wrap });
  }
}

function paintFoliage(random) {
  const paint = new Painter(AREAS.foliage), noise = noiseFrom(random);
  const clump = (x, y) => noise(x / 32, y / 32) * 0.65 + noise(x / 16 + 9, y / 16) * 0.35;
  paint.fill(() => [0.13, 0.17, 0.13]);
  for (const [count, tone, from] of [[1300, 0.3, 0], [1300, 0.5, 0.3], [1500, 0.75, 0.42], [1300, 1.02, 0.52]]) for (let i = 0; i < count; i++) {
    const x = random() * 512, y = random() * 512, high = clump(x, y);
    if (high < from) continue;
    rosette(paint, random, { x, y, leaves: 5, length: random.between(9, 16), slim: 0.46, tone: tone * lerp(0.75, 1.25, high), warm: random.between(-0.04, 0.14), wrap: true });
  }
  return paint;
}

function paintSprig(name, random, { count, length, slim, wide, tall }) {
  const paint = new Painter(AREAS[name]);
  const spots = Array.from({ length: count }, (_, i) => {
    const angle = i * 2.399963, reach = Math.sqrt((i + 0.4) / count) * random.between(0.85, 1.12);
    return { x: 128 + Math.cos(angle) * reach * wide, y: 122 + Math.sin(angle) * reach * tall };
  });
  for (const { x, y } of spots) {
    const dx = x - 128, dy = 240 - y;
    paint.leaf({ x: 128, y: 240, angle: Math.atan2(dy, dx), length: Math.hypot(dx, dy), width: 5, tone: 0.28, outline: () => 1 });
  }
  for (const [share, tone] of [[1, 0.42], [0.85, 0.68], [0.6, 1]]) for (const spot of spots) {
    if (random() > share) continue;
    const shift = 9 * (1 - share);
    rosette(paint, random, { x: spot.x + random.between(-shift, shift), y: spot.y - shift, leaves: 7, length: length * lerp(0.8, 1, share), slim, tone: tone * lerp(1.12, 0.82, spot.y / 256), warm: random.between(-0.04, 0.13) });
  }
  return paint;
}

function noiseFrom(random) {
  const table = Float32Array.from({ length: 4096 }, random);
  const at = (x, y) => table[((x & 63) + (y & 63) * 64)];
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy);
    return lerp(lerp(at(ix, iy), at(ix + 1, iy), fx), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), fx), fy);
  };
}

function paintBark(random) {
  const paint = new Painter(AREAS.bark), noise = noiseFrom(random);
  paint.fill((x, y) => {
    const around = Math.abs(x - 128) / 4; // Mirrored, so the two edges of a trunk meet.
    const streak = noise(around * 1.6 + noise(around, y / 40) * 1.5, y / 45), fine = noise(around * 3.1, y / 9);
    const lichen = smooth(0.5, 0.95, noise(around / 2.5 + 20, y / 17) * 0.7 + fine * 0.3);
    const moss = smooth(0.6, 0.85, noise(around / 5 + 40, y / 60));
    const shade = lerp(0.28, 0.72, streak * 0.65 + fine * 0.35) + lichen * 0.2;
    return [shade * (1 - moss * 0.3), shade * (0.97 + moss * 0.05), shade * (0.92 - moss * 0.35)];
  });
  return paint;
}

function paintBanana(random) {
  const paint = new Painter(AREAS.banana), noise = noiseFrom(random);
  const tears = Array.from({ length: 13 }, () => ({ side: random() < 0.5 ? -1 : 1, s: random.between(0.14, 0.9), depth: random.between(0.35, 0.8) }));
  paint.leaf({ x: 128, y: 506, angle: Math.PI / 2, length: 500, width: 226, tone: 0.8, vein: 0.55,
    outline: s => (s < 0.06 ? 0.05 : Math.min(1, ((s - 0.06) * 6) ** 0.6) * Math.min(1, ((1 - s) * 2.6) ** 0.6) * (0.93 + 0.07 * Math.sin(s * 31))),
    detail: (s, t) => {
      const along = s - Math.abs(t) * 0.07;
      return (0.88 + 0.16 * Math.sin(along * 210)) * lerp(0.86, 1.14, noise(along * 30, t * 2 + 5)) * (1 - 0.18 * Math.abs(t));
    } });
  for (let y = 0; y < paint.h; y++) for (let x = 0; x < paint.w; x++) {
    const s = 1 - y / paint.h, t = x / paint.w * 2 - 1;
    for (const tear of tears) {
      if (Math.sign(t) !== tear.side) continue;
      const opening = (Math.abs(t) - (1 - tear.depth)) * 0.03;
      if (Math.abs(s - Math.abs(t) * 0.07 - tear.s) < opening) paint.alpha[y * paint.w + x] = 0;
    }
  }
  return paint;
}

function paintFrond(random) {
  const paint = new Painter(AREAS.frond);
  paint.leaf({ x: 96, y: 504, angle: Math.PI / 2, length: 488, width: 8, tone: 0.5, warm: 0.12, outline: s => 1 - s * 0.7 });
  const pairs = 21;
  for (let i = 0; i < pairs; i++) {
    const s = i / pairs, y = 470 - s * 436, reach = 84 * Math.min(1, 0.55 + s * 2.6) * (1 - s ** 2.3 * 0.84);
    for (const side of [-1, 1]) {
      const angle = Math.PI / 2 - side * (1.3 - s * 0.5), tone = random.between(0.72, 0.95), ribs = Math.max(3, Math.round(reach / 6));
      const at = k => ({ x: 96 + Math.cos(angle) * reach * k, y: y + side * 3 - Math.sin(angle) * reach * k });
      for (let k = 0; k < ribs; k++) for (const edge of [-1, 1]) {
        const along = k / ribs;
        paint.leaf({ ...at(along), angle: angle + edge * 1.05, length: (14.5 - s * 5) * (1 - along ** 2 * 0.65), width: 7.5, tone: tone * random.between(0.82, 1.15) * (edge > 0 ? 1.05 : 0.86), warm: 0.02 + s * 0.05, outline: t => (1 - t ** 2.5) });
      }
      paint.leaf({ ...at(0), angle, length: reach, width: 4, tone: tone * 1.1, outline: t => 1 - t * 0.6 });
    }
  }
  return paint;
}

function paintConifer(random) {
  const paint = new Painter(AREAS.conifer);
  paint.leaf({ x: 96, y: 504, angle: Math.PI / 2, length: 480, width: 9, tone: 0.28, outline: s => 1 - s * 0.8 });
  for (const [count, tone] of [[34, 0.42], [34, 0.66], [30, 0.95]]) for (let i = 0; i < count; i++) {
    const s = (i + random()) / count, side = i % 2 ? 1 : -1, reach = 84 * Math.min(1, 0.4 + s * 2.5) * (1 - s ** 2 * 0.75) * random.between(0.7, 1.1);
    const x = 96, y = 480 - s * 415, angle = Math.PI / 2 - side * random.between(0.75, 1.15);
    for (let k = 0; k < 7; k++) {
      const along = k / 7 * reach * 0.72, bend = random.between(-0.75, 0.75);
      paint.leaf({ x: x + Math.cos(angle) * along, y: y - Math.sin(angle) * along, angle: angle + bend, length: reach * 0.42 + 9, width: 9,
        tone: tone * random.between(0.75, 1.15), warm: random.between(-0.05, 0.05), outline: t => (1 - t ** 3) });
    }
  }
  return paint;
}

function paintGrass(random) {
  const paint = new Painter(AREAS.grass, 6);
  for (const [count, tone] of [[16, 0.42], [16, 0.7], [13, 0.95]]) for (let i = 0; i < count; i++) {
    const x = 64 + random.between(-26, 26), lean = (x - 64) / 26;
    paint.leaf({ x, y: 252, angle: Math.PI / 2 - lean * 0.28 + random.between(-0.12, 0.12), length: random.between(120, 238), width: random.between(9, 14),
      tone: tone * random.between(0.8, 1.15), warm: random.between(0, 0.16), outline: s => (1 - s ** 1.8) });
  }
  return paint;
}

function paintGinger() {
  const paint = new Painter(AREAS.ginger, 6);
  paint.leaf({ x: 64, y: 252, angle: Math.PI / 2, length: 246, width: 106, tone: 0.84, vein: 0.45,
    outline: s => (s < 0.05 ? 0.07 : Math.sin(Math.PI * ((s - 0.05) / 0.95) ** 0.85) ** 0.75),
    detail: (s, t) => 0.93 + 0.1 * Math.sin((s - Math.abs(t) * 0.12) * 95) });
  return paint;
}

const encode = value => Math.round(clamp(value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055) * 255);
const decode = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

/** Halves an area in linear light, then grows leaf colour outwards so mipmaps never pick up black. */
function shrink(paint) {
  const { width, height, w } = paint, rgb = new Float32Array(width * height * 3), alpha = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * width + x;
    for (const source of [0, 1, w, w + 1]) {
      const from = y * 2 * w + x * 2 + source;
      if (!paint.alpha[from]) continue;
      alpha[at] += 0.25;
      for (let c = 0; c < 3; c++) rgb[at * 3 + c] += paint.rgb[from * 3 + c];
    }
    if (alpha[at]) for (let c = 0; c < 3; c++) rgb[at * 3 + c] /= alpha[at] * 4;
  }
  const mean = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < alpha.length; i++) {
    total += alpha[i];
    for (let c = 0; c < 3; c++) mean[c] += rgb[i * 3 + c] * alpha[i];
  }
  for (let c = 0; c < 3; c++) mean[c] /= total;
  const known = Uint8Array.from(alpha, a => (a > 0 ? 1 : 0));
  for (let pass = 0; pass < 14; pass++) {
    const before = known.slice();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const at = y * width + x;
      if (before[at]) continue;
      let count = 0;
      const sum = [0, 0, 0];
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const near = (y + dy) * width + x + dx;
        if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height || !before[near]) continue;
        count++;
        for (let c = 0; c < 3; c++) sum[c] += rgb[near * 3 + c];
      }
      if (!count) continue;
      known[at] = 1;
      for (let c = 0; c < 3; c++) rgb[at * 3 + c] = sum[c] / count;
    }
  }
  for (let i = 0; i < known.length; i++) if (!known[i]) rgb.set(mean, i * 3);
  return { width, height, rgb, alpha, mean };
}

function paintTexture() {
  const painted = {
    foliage: paintFoliage(randomFrom(11)),
    sprig0: paintSprig('sprig0', randomFrom(21), { count: 26, length: 31, slim: 0.46, wide: 88, tall: 82 }),
    sprig1: paintSprig('sprig1', randomFrom(22), { count: 24, length: 35, slim: 0.33, wide: 84, tall: 88 }),
    sprig2: paintSprig('sprig2', randomFrom(23), { count: 17, length: 41, slim: 0.58, wide: 82, tall: 78 }),
    sprig3: paintSprig('sprig3', randomFrom(24), { count: 34, length: 25, slim: 0.5, wide: 92, tall: 84 }),
    bark: paintBark(randomFrom(31)),
    banana: paintBanana(randomFrom(41)),
    frond: paintFrond(randomFrom(51)),
    conifer: paintConifer(randomFrom(61)),
    grass: paintGrass(randomFrom(71)),
    ginger: paintGinger(),
  };
  const pixels = Buffer.alloc(SIZE * SIZE * 4), means = {};
  for (const [name, paint] of Object.entries(painted)) {
    const { width, height, rgb, alpha, mean } = shrink(paint), [left, top] = AREAS[name];
    means[name] = mean;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = y * width + x, to = ((y + top) * SIZE + x + left) * 4;
      for (let c = 0; c < 3; c++) pixels[to + c] = encode(rgb[from * 3 + c]);
      pixels[to + 3] = Math.round(alpha[from] * 255);
    }
  }
  return { pixels, means };
}

// ---------------------------------------------------------------- Geometry

const texture = paintTexture();

/** Triangles of one plant. Colours are the wanted average surface colour; the atlas brightness is divided out. */
class Plant {
  positions = []; normals = []; uvs = []; colors = []; indices = [];
  get triangles() { return this.indices.length / 3; }
  /** s runs across the area, t from its base (0) to its tip (1). */
  vertex(point, normal, area, s, t, color) {
    const [x, y, width, height, inset] = AREAS[area], mean = texture.means[area];
    this.positions.push(point.x, point.y, point.z);
    this.normals.push(...normal.clone().normalize());
    this.uvs.push((x + lerp(inset, width - inset, clamp(s))) / SIZE, (y + lerp(height - inset, inset, clamp(t))) / SIZE);
    this.colors.push(clamp(color.r / mean[0]), clamp(color.g / mean[1]), clamp(color.b / mean[2]));
    return this.positions.length / 3 - 1;
  }
  /** Winds the triangle so its front faces the side its normals point to. */
  triangle(a, b, c) {
    const [pa, pb, pc] = [a, b, c].map(i => V().fromArray(this.positions, i * 3));
    const face = pb.sub(pa).cross(pc.sub(pa));
    const normal = V();
    for (const i of [a, b, c]) normal.add(V().fromArray(this.normals, i * 3));
    this.indices.push(...(face.dot(normal) < 0 ? [a, c, b] : [a, b, c]));
  }
  quad(a, b, c, d) { this.triangle(a, b, c); this.triangle(a, c, d); }
}

/** A trunk or branch along points; radii per point. */
function tube(plant, points, radii, sides, color) {
  let previous;
  points.forEach((point, ring) => {
    const direction = points[Math.min(ring + 1, points.length - 1)].clone().sub(points[Math.max(ring - 1, 0)]).normalize();
    const side = Math.abs(direction.y) > 0.9 ? V(1, 0, 0) : UP.clone().cross(direction).normalize();
    const other = direction.clone().cross(side).normalize();
    side.crossVectors(other, direction);
    const current = [];
    for (let k = 0; k <= sides; k++) {
      const angle = k / sides * Math.PI * 2;
      const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
      current.push(plant.vertex(point.clone().addScaledVector(normal, radii[ring]), normal, 'bark', k / sides, ring % 2, color(point, ring / (points.length - 1))));
    }
    if (previous) for (let k = 0; k < sides; k++) plant.quad(previous[k], previous[k + 1], current[k + 1], current[k]);
    previous = current;
  });
}

/** An arching leaf: a strip that starts at pitch, bends down by droop (radians) and is folded along its middle. */
function blade(plant, { base, yaw, pitch, droop, length, width, area, segments, fold = 0.25, color, folded = true, light = 0.45 }) {
  const out = V(Math.cos(yaw), 0, Math.sin(yaw)), side = V(-Math.sin(yaw), 0, Math.cos(yaw));
  const point = base.clone();
  let previous;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, angle = pitch - droop * t ** 1.25;
    const direction = out.clone().multiplyScalar(Math.cos(angle)).addScaledVector(UP, Math.sin(angle));
    if (i) point.addScaledVector(direction, length / segments);
    const normal = out.clone().multiplyScalar(-Math.sin(angle)).addScaledVector(UP, Math.cos(angle)).lerp(UP, light);
    const edge = sign => point.clone().addScaledVector(side, sign * width / 2).addScaledVector(normal, -fold * width / 2);
    const tint = color(t, point);
    const row = [plant.vertex(edge(-1), normal.clone().addScaledVector(side, -fold), area, 0, t, tint)];
    if (folded) row.push(plant.vertex(point, normal, area, 0.5, t, tint));
    row.push(plant.vertex(edge(1), normal.clone().addScaledVector(side, fold), area, 1, t, tint));
    if (previous) for (let k = 0; k < row.length - 1; k++) plant.quad(previous[k], previous[k + 1], row[k + 1], row[k]);
    previous = row;
  }
}

// ---------------------------------------------------------------- Crowns

const SPHERES = [0, 1].map(detail => {
  const geometry = new IcosahedronGeometry(1, detail), source = geometry.attributes.position, points = [], faces = [], seen = new Map();
  for (let i = 0; i < source.count; i++) {
    const point = V().fromBufferAttribute(source, i), key = point.toArray().map(x => x.toFixed(4)).join();
    if (!seen.has(key)) seen.set(key, points.push(point) - 1);
    if (i % 3 === 0) faces.push([]);
    faces.at(-1).push(seen.get(key));
  }
  return { points, faces };
});
const SKY = Array.from({ length: 32 }, (_, i) => {
  const y = (i + 0.5) / 32, r = Math.sqrt(1 - y * y), angle = i * 2.399963;
  return V(Math.cos(angle) * r, y, Math.sin(angle) * r);
});

/** Round leaf masses that together make a crown: { center, radius, squash, hue }. */
function lobesFrom(random, rings, squash = 0.86) {
  return rings.flatMap(({ y, count, out, radius, x = 0, z = 0 }) => {
    const turn = random() * 7;
    return Array.from({ length: count }, (_, i) => {
      const angle = turn + (i + random.between(-0.22, 0.22)) / count * Math.PI * 2, reach = out * random.between(0.85, 1.15);
      return { center: V(x + Math.cos(angle) * reach, y + random.between(-0.45, 0.45), z + Math.sin(angle) * reach),
        radius: radius * random.between(0.84, 1.14), squash, hue: random.between(-1, 1) };
    });
  });
}
/** Smaller masses on the outside of the crown that break up the round outline. */
function bumpsFrom(random, lobes, middle, each) {
  return lobes.flatMap(lobe => Array.from({ length: each }, () => {
    const direction = V(random.between(-1, 1), random.between(-0.15, 1.1), random.between(-1, 1)).normalize()
      .addScaledVector(lobe.center.clone().sub(middle).normalize(), 0.7).normalize();
    return { center: lobe.center.clone().addScaledVector(direction, lobe.radius * 0.72), radius: lobe.radius * random.between(0.36, 0.52),
      squash: 0.9, hue: lobe.hue + random.between(-0.5, 0.5) };
  }));
}
const depthIn = (lobe, point) => Math.hypot(point.x - lobe.center.x, (point.y - lobe.center.y) / lobe.squash, point.z - lobe.center.z) / lobe.radius;

function openSky(point, lobes) {
  let open = 0, total = 0;
  for (const ray of SKY) {
    const weight = 0.35 + ray.y;
    total += weight;
    const blocked = lobes.some(lobe => {
      const to = lobe.center.clone().sub(point), along = to.dot(ray);
      return along > 0 && to.lengthSq() - along * along < (lobe.radius * 0.88) ** 2;
    });
    if (!blocked) open += weight;
  }
  return open / total;
}

/** palette: deep, mid, sun. Dark inside and below, yellow-green where the crown sees the sky. */
function crownShader(lobes, palette) {
  const top = Math.max(...lobes.map(l => l.center.y + l.radius * l.squash)), bottom = Math.min(...lobes.map(l => l.center.y - l.radius * l.squash));
  return (point, normal, lobe) => {
    const open = openSky(point.clone().addScaledVector(normal, 0.25), lobes), height = (point.y - bottom) / (top - bottom);
    const light = open * (0.62 + 0.38 * height) * (0.72 + 0.28 * normal.y);
    let color = mix(palette.deep, palette.mid, smooth(0.03, 0.42, light));
    color = mix(color, palette.sun, smooth(0.36, 0.92, light) * 0.95);
    const hue = lobe?.hue ?? 0;
    color.r *= 1 + hue * 0.16; color.g *= 1 + hue * 0.05; color.b *= 1 - hue * 0.03;
    return color;
  };
}

/** Leaf masses as closed low spheres; faces hidden inside a neighbour or below floor are left out. */
function solidLobes(plant, random, lobes, detail, grow, { shade, middle, floor = -Infinity, roughness = 0.13 }) {
  const { points, faces } = SPHERES[detail];
  for (const lobe of lobes) {
    const turn = random() * 7, lean = random.between(0.2, 0.5), tile = 7.2, shift = [random.between(0.47, 0.53), random.between(0.47, 0.53)];
    const own = points.map(p => {
      const direction = p.clone().applyAxisAngle(V(1, 0, 0), lean).applyAxisAngle(UP, turn);
      const radius = lobe.radius * grow * (1 + random.between(-roughness, roughness));
      const point = lobe.center.clone().add(V(direction.x, direction.y * lobe.squash, direction.z).multiplyScalar(radius));
      point.y = Math.max(0, point.y);
      const normal = direction.clone().addScaledVector(point.clone().sub(middle).normalize(), 0.45).normalize();
      return { point, normal, color: shade(point, normal, lobe) };
    });
    const made = new Map();
    for (const face of faces) {
      const corners = face.map(i => own[i]);
      if (corners.every(c => c.point.y < floor)) continue;
      const center = corners.reduce((sum, c) => sum.add(c.point), V()).multiplyScalar(1 / 3);
      if (lobes.some(other => other !== lobe && [center, ...corners.map(c => c.point)].every(p => depthIn(other, p) < 0.97 * grow))) continue;
      const flat = corners[1].point.clone().sub(corners[0].point).cross(corners[2].point.clone().sub(corners[0].point));
      const axis = [Math.abs(flat.x), Math.abs(flat.y), Math.abs(flat.z)], main = axis.indexOf(Math.max(...axis));
      plant.triangle(...face.map(i => {
        const key = `${i}:${main}`;
        if (!made.has(key)) {
          const { point, normal, color } = own[i], local = point.clone().sub(lobe.center).toArray();
          const [s, t] = main === 0 ? [local[2], local[1]] : main === 1 ? [local[0], local[2]] : [local[0], local[1]];
          made.set(key, plant.vertex(point, normal, 'foliage', shift[0] + s / tile, shift[1] + t / tile, color));
        }
        return made.get(key);
      }));
    }
  }
}

/** Joins the closest, smallest leaf masses until only count are left. */
function mergeLobes(lobes, count) {
  const merged = lobes.slice();
  while (merged.length > count) {
    let pair, nearest = Infinity;
    for (let a = 0; a < merged.length; a++) for (let b = a + 1; b < merged.length; b++) {
      const gap = merged[a].center.distanceTo(merged[b].center) + 3 * Math.cbrt(merged[a].radius ** 3 + merged[b].radius ** 3);
      if (gap < nearest) { nearest = gap; pair = [a, b]; }
    }
    const [second] = merged.splice(pair[1], 1), first = merged[pair[0]], share = second.radius ** 3 / (first.radius ** 3 + second.radius ** 3);
    merged[pair[0]] = { center: first.center.clone().lerp(second.center, share), radius: Math.cbrt(first.radius ** 3 + second.radius ** 3) * 1.04, squash: first.squash, hue: lerp(first.hue, second.hue, share) };
  }
  return merged;
}

/** The far crown: the same masses, joined only as much as the limit needs, with a leafy edge. */
function farCrown(plant, random, lobes, limit, cards, size, options) {
  const base = structuredClone({ positions: plant.positions, normals: plant.normals, uvs: plant.uvs, colors: plant.colors, indices: plant.indices });
  for (let count = lobes.length; count > 0; count--) {
    Object.assign(plant, structuredClone(base));
    const joined = mergeLobes(lobes, count);
    solidLobes(plant, random, joined, 0, 1.08, { ...options, roughness: 0.05 });
    prune(plant, [-0.08, 0.2, 0.6], 70);
    if (plant.triangles > limit - cards * 2) continue;
    leafCards(plant, random, joined, Math.floor((limit - plant.triangles) / 2), size, options);
    return;
  }
}

/** Leaf sprays spread evenly over the visible crown, standing off it so the outline is leafy. */
function leafCards(plant, random, lobes, count, size, { shade, middle, floor = -Infinity, sprigs = [0, 1, 2, 3] }) {
  const placed = [], weights = lobes.map(l => l.radius ** 2), total = weights.reduce((a, b) => a + b);
  const sample = () => {
    for (;;) {
      let pick = random() * total, index = 0;
      while ((pick -= weights[index]) > 0 && index < lobes.length - 1) index++;
      const lobe = lobes[index], y = random.between(-0.8, 1), r = Math.sqrt(1 - y * y), angle = random() * Math.PI * 2;
      const normal = V(Math.cos(angle) * r, y, Math.sin(angle) * r);
      const point = lobe.center.clone().add(V(normal.x, normal.y * lobe.squash, normal.z).multiplyScalar(lobe.radius));
      if (point.y > floor + size * 0.2 && !lobes.some(other => other !== lobe && depthIn(other, point) < 0.94)) return { lobe, normal, point };
    }
  };
  for (let i = 0; i < count; i++) {
    let best, distance = -1;
    for (let tries = 0; tries < 9; tries++) {
      const candidate = sample();
      const nearest = Math.min(1e9, ...placed.map(p => p.distanceToSquared(candidate.point)));
      if (nearest > distance) { best = candidate; distance = nearest; }
    }
    const { lobe, normal, point } = best;
    placed.push(point);
    const tangent = V(random.between(-1, 1), random.between(-0.6, 1), random.between(-1, 1)).cross(normal).normalize();
    const tilt = random.between(0.12, Math.min(0.75, 1 / size)), along = tangent.multiplyScalar(Math.cos(tilt)).addScaledVector(normal, Math.sin(tilt));
    const across = along.clone().cross(normal).normalize(), scale = size * random.between(0.78, 1.2);
    point.addScaledVector(normal, -0.075 * scale * scale / lobe.radius); // Flat cards would float over the round mass.
    const lit = normal.clone().addScaledVector(point.clone().sub(middle).normalize(), 0.45).normalize();
    const area = `sprig${sprigs[Math.floor(random() * sprigs.length)]}`, flip = random() < 0.5, tone = random.between(0.86, 1.14);
    const corner = (s, t) => {
      const p = point.clone().addScaledVector(across, (s - 0.5) * scale).addScaledVector(along, (t - 0.45) * scale);
      const color = shade(p, lit, lobe).multiplyScalar(tone * (0.8 + 0.28 * t));
      return plant.vertex(p, lit.clone().addScaledVector(across, (s - 0.5) * 0.5).addScaledVector(along, t * 0.3), area, flip ? 1 - s : s, t, color);
    };
    plant.quad(corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1));
  }
}

// ---------------------------------------------------------------- Plants

const PALE = linear('#b9b09d'), DARK = linear('#705f4c'), MOSS = linear('#5d6c3e');
/** Art direction colours are the look on screen. The filmic curve darkens and saturates, so the surface is lighter and greyer. */
function leafColor(hex, gain = 1.35) {
  const color = linear(hex), grey = color.r * 0.3 + color.g * 0.6 + color.b * 0.1;
  return color.lerp(new Color(grey, grey, grey), 0.1).multiplyScalar(gain);
}
const palette = (deep, mid, sun) => ({ deep: leafColor(deep, 1.6), mid: leafColor(mid, 1.45), sun: leafColor(sun, 1.2) });
const LIMITS = { tree: { Near: 2600, Mid: 700, Far: 130 }, small: { Near: 900, Mid: 260, Far: 60 }, clump: { Mid: 260, Far: 70 }, verge: { Near: 160, Mid: 40 } };

const TREES = [
  { height: 14, seed: 101, colors: palette('#1c4022', '#3a6c2c', '#86a53f'), bark: mix(PALE, DARK, 0.45), radius: 0.42, buttress: 5, sprigs: [0, 1, 0, 3],
    rings: [{ y: 7.6, count: 5, out: 3.2, radius: 2.25 }, { y: 10.4, count: 3, out: 1.7, radius: 2.35 }], perch: 4.4 },
  { height: 19, seed: 202, colors: palette('#204526', '#416f33', '#8fa650'), bark: PALE, radius: 0.5, buttress: 6, sprigs: [1, 3], squash: 0.72,
    rings: [{ y: 14.7, count: 6, out: 4, radius: 2.15 }, { y: 16.4, count: 3, out: 1.7, radius: 2.2 }], perch: 9.5 },
  { height: 12, seed: 303, colors: palette('#26491f', '#4d7a2c', '#9aa845'), bark: mix(PALE, DARK, 0.7), radius: 0.3, buttress: 0, sprigs: [2, 0, 2], 
    rings: [{ y: 4.7, count: 4, out: 2.5, radius: 1.9 }, { y: 7.4, count: 4, out: 1.9, radius: 2.05 }, { y: 9.7, count: 1, out: 0.3, radius: 2.1 }] },
  { height: 16, seed: 404, colors: palette('#1b3d22', '#33622d', '#74963f'), bark: mix(PALE, DARK, 0.6), radius: 0.42, buttress: 4, sprigs: [3, 0, 1],
    rings: [{ y: 6.9, count: 3, out: 2.5, radius: 2 }, { y: 9.9, count: 4, out: 2.4, radius: 2.15 }, { y: 13.2, count: 2, out: 1.1, radius: 2.2 }], perch: 3.6 },
];

function buttress(plant, spec, random) {
  for (let i = 0; i < spec.buttress; i++) {
    const angle = (i + random.between(-0.2, 0.2)) / spec.buttress * Math.PI * 2, out = V(Math.cos(angle), 0, Math.sin(angle)), side = V(-out.z, 0, out.x);
    const reach = random.between(1.1, 1.7), top = random.between(1.9, 3), r = spec.radius;
    const ridge = [[r * 0.8, top], [r + reach * 0.3, top * 0.42], [r + reach, 0]];
    for (const sign of [-1, 1]) {
      const normal = side.clone().multiplyScalar(sign).addScaledVector(out, 0.35), tint = mix(spec.bark, MOSS, 0.4);
      const outer = ridge.map(([x, y], k) => plant.vertex(out.clone().multiplyScalar(x).setY(y), normal, 'bark', 0.5 + sign * 0.02, 1 - k / 2, tint));
      const inner = ridge.map(([, y], k) => plant.vertex(out.clone().multiplyScalar(r * 0.55).addScaledVector(side, sign * r * 0.62).setY(y), normal, 'bark', 0.5 + sign * 0.35, 1 - k / 2, tint.clone().multiplyScalar(0.6)));
      for (let k = 0; k < 2; k++) plant.quad(outer[k], outer[k + 1], inner[k + 1], inner[k]);
    }
  }
}

function tree(spec, detail) {
  const plant = new Plant(), shape = randomFrom(spec.seed), random = randomFrom(spec.seed + { Near: 1, Mid: 2, Far: 3 }[detail]);
  const lobes = lobesFrom(shape, spec.rings, spec.squash), middle = lobes.reduce((sum, l) => sum.add(l.center), V()).multiplyScalar(1 / lobes.length);
  middle.y -= 1;
  const bumps = bumpsFrom(shape, lobes, middle, 2), bend = V(shape.between(-0.5, 0.5), 0, shape.between(-0.5, 0.5));
  const crown = [...lobes, ...bumps], options = { middle, shade: crownShader(crown, spec.colors), sprigs: spec.sprigs };
  const crownBase = Math.min(...lobes.map(l => l.center.y - l.radius * l.squash));
  const trunkAt = t => bend.clone().multiplyScalar(Math.sin(t * Math.PI)).setY(t * middle.y);
  const barkColor = point => mix(mix(spec.bark, MOSS, 0.45 * (1 - point.y / 3)), DARK, 0.75 * smooth(crownBase - 1, crownBase + 1.5, point.y));
  const rings = { Near: 7, Mid: 4, Far: 2 }[detail], sides = { Near: 8, Mid: 5, Far: 3 }[detail];
  tube(plant, Array.from({ length: rings }, (_, i) => trunkAt(i / (rings - 1))),
    Array.from({ length: rings }, (_, i) => spec.radius * lerp(1.12, 0.5, i / (rings - 1))), sides, barkColor);
  if (detail === 'Near') {
    buttress(plant, spec, random);
    for (const lobe of lobes) {
      const from = trunkAt(random.between(0.72, 0.95)), elbow = from.clone().lerp(lobe.center, 0.55);
      elbow.y -= 0.5;
      tube(plant, [from, elbow, lobe.center], [0.17, 0.12, 0.06], 4, () => mix(spec.bark, DARK, 0.55));
    }
    if (spec.perch) for (let i = 0; i < 11; i++) {
      const base = trunkAt(spec.perch / middle.y);
      blade(plant, { base, yaw: i * 2.4, pitch: random.between(0.7, 1.2), droop: random.between(1.1, 1.9), length: random.between(1, 1.5), width: 0.3, area: 'ginger', segments: 2, folded: false,
        color: t => mix(leafColor('#2f5a26'), leafColor('#86a043'), t) });
    }
  }
  if (detail === 'Far') farCrown(plant, random, lobes, LIMITS.tree.Far, 11, 2.8, options);
  else {
    solidLobes(plant, random, lobes, detail === 'Near' ? 1 : 0, detail === 'Near' ? 0.97 : 1.06, options);
    solidLobes(plant, random, bumps, detail === 'Near' ? 1 : 0, detail === 'Near' ? 1 : 1.06, options);
    prune(plant);
    const cards = Math.floor((LIMITS.tree[detail] - plant.triangles) / 2);
    leafCards(plant, random, crown, cards, detail === 'Near' ? 1.55 : 2.5, options);
  }
  return plant;
}

const CLUMPS = [
  { seed: 510, colors: palette('#1c4022', '#3f6c2a', '#8ca53f'), crowns: [[-2.9, -1.2, 9.6, 3], [2.6, -2.2, 8.2, 2.9], [0.9, 2.9, 10.6, 2.9]] },
  { seed: 620, colors: palette('#1c3f23', '#386730', '#7f9c42'), crowns: [[-3.7, 0.3, 8.4, 2.6], [0.2, -2.8, 10.9, 2.8], [3.6, 0.6, 9, 2.8], [-0.4, 2.9, 8, 2.5]] },
];
function clump(spec, detail) {
  const plant = new Plant(), shape = randomFrom(spec.seed), random = randomFrom(spec.seed + { Mid: 2, Far: 3 }[detail]);
  const lobes = spec.crowns.flatMap(([x, z, top, radius]) => {
    const hue = shape.between(-1.7, 1.7), side = shape() * 7;
    return [
      { center: V(x, top - radius * 0.95, z), radius, squash: 0.95, hue },
      { center: V(x * 1.22 + Math.cos(side), top - radius * 2.05, z * 1.22 + Math.sin(side)), radius: radius * 1.08, squash: 1.05, hue: hue - 0.25 },
    ];
  });
  const middle = V(0, 3, 0), bumps = bumpsFrom(shape, lobes, middle, 2);
  const options = { middle, floor: 1.4, shade: crownShader([...lobes, ...bumps], spec.colors) };
  if (detail === 'Far') farCrown(plant, random, lobes, LIMITS.clump.Far, 4, 3.2, options);
  else {
    solidLobes(plant, random, lobes, 0, 1.06, options);
    prune(plant);
    leafCards(plant, random, lobes, Math.floor((LIMITS.clump.Mid - plant.triangles) / 2), 2.7, options);
  }
  return plant;
}

function treeFern({ height, seed, fronds, length }, detail) {
  const plant = new Plant(), random = randomFrom(seed), crown = V(0.12, height - length * 0.3, -0.08);
  const at = { Near: { rings: 6, sides: 6, fronds, segments: 6, dead: 7 }, Mid: { rings: 3, sides: 4, fronds: 17, segments: 3, dead: 2 }, Far: { rings: 2, sides: 3, fronds: 13, segments: 2, dead: 0 } }[detail];
  tube(plant, Array.from({ length: at.rings }, (_, i) => V(Math.sin(i / (at.rings - 1) * 3) * 0.12 + crown.x * i / (at.rings - 1), crown.y * i / (at.rings - 1), crown.z * i / (at.rings - 1))),
    Array.from({ length: at.rings }, (_, i) => lerp(0.15, 0.1, i / (at.rings - 1))), at.sides, (_, t) => mix(linear('#80694f'), linear('#6a5540'), t));
  const deep = leafColor('#2c5425'), mid = leafColor('#4d7f30'), tip = leafColor('#94ab46');
  for (let i = 0; i < at.fronds; i++) {
    const upper = i % 3 === 0, tone = random.between(0.85, 1.12);
    blade(plant, { base: crown, yaw: i * 2.399963 + random.between(-0.2, 0.2), pitch: upper ? random.between(0.85, 1.15) : random.between(0.3, 0.7), droop: random.between(1.05, 1.45),
      length: length * random.between(0.88, 1.1), width: length * { Near: 0.42, Mid: 0.46, Far: 0.66 }[detail], area: 'frond', segments: at.segments, folded: detail !== 'Far', fold: 0.35,
      color: t => mix(mix(deep, mid, t * 3), tip, (t - 0.25) * (upper ? 1 : 0.7)).multiplyScalar(tone) });
  }
  for (let i = 0; i < at.dead; i++) blade(plant, { base: crown.clone().setY(crown.y - 0.1), yaw: i * 2.1 + 0.4, pitch: -0.5, droop: 0.95, length: length * 0.6, width: 0.45, area: 'frond', segments: 3, folded: false,
    color: () => linear('#8a6a42') });
  if (detail === 'Near') for (let i = 0; i < 3; i++) blade(plant, { base: crown, yaw: i * 2.1, pitch: 1.5, droop: 6.2, length: length * 0.52, width: 0.08, area: 'bark', segments: 7, folded: false, color: () => linear('#8d8a4a') });
  return plant;
}

function gingerCane(plant, random, { base, yaw, pitch, length, leaves, colors, segments, size }) {
  const out = V(Math.cos(yaw), 0, Math.sin(yaw)), points = [base.clone()];
  for (let i = 1; i <= leaves; i++) {
    const angle = pitch - 0.9 * (i / leaves) ** 2;
    points.push(points.at(-1).clone().addScaledVector(out, Math.cos(angle) * length / leaves).addScaledVector(UP, Math.sin(angle) * length / leaves));
  }
  tube(plant, [points[0], points[Math.ceil(leaves / 2)], points[leaves]], [0.035, 0.028, 0.012], 3, () => colors.deep);
  for (let i = 1; i <= leaves; i++) {
    const last = i === leaves, side = i % 2 ? 1 : -1;
    blade(plant, { base: points[i], yaw: last ? yaw : yaw + side * random.between(0.75, 1.15), pitch: random.between(0.35, 0.75), droop: random.between(0.9, 1.4), length: size * random.between(0.85, 1.15), width: size * 0.36,
      area: 'ginger', segments, folded: false, color: t => mix(mix(colors.deep, colors.mid, 0.3 + i / leaves), colors.sun, t * 0.35 + i / leaves * 0.4) });
  }
}

const SHRUB = palette('#23491f', '#4a7a2b', '#9aa945');
function leafyShrub(detail) {
  const plant = new Plant(), shape = randomFrom(707), random = randomFrom(708);
  const lobes = lobesFrom(shape, [{ y: 0.65, count: 4, out: 0.78, radius: 0.68 }, { y: 1.25, count: 2, out: 0.35, radius: 0.68 }], 0.95), middle = V(0, 0.5, 0);
  const options = { middle, floor: 0.02, shade: crownShader(lobes, SHRUB), sprigs: [2, 0, 2] };
  if (detail === 'Far') {
    farCrown(plant, random, lobes, LIMITS.small.Far, 8, 1.35, options);
    return plant;
  }
  const near = detail === 'Near';
  solidLobes(plant, random, lobes, near ? 1 : 0, 0.95, options);
  for (let i = 0; i < (near ? 9 : 4); i++) gingerCane(plant, random, { base: V(0, 0.1, 0), yaw: i * 2.4, pitch: random.between(1.05, 1.4), length: random.between(1.9, 2.35), leaves: near ? 7 : 4, segments: near ? 2 : 1,
    size: near ? 0.62 : 0.85, colors: SHRUB });
  leafCards(plant, random, lobes, Math.max(0, Math.floor((LIMITS.small[detail] - plant.triangles) / 2)), near ? 0.7 : 1, options);
  return plant;
}

function bananaClump(detail) {
  const plant = new Plant(), random = randomFrom(808), at = { Near: [6, 6, 3], Mid: [2, 3, 0], Far: [1, 0, 0] }[detail];
  const stems = [[0, 0, 1.75, 1], [0.6, 0.3, 1.25, 0.82], [-0.45, 0.55, 1, 0.75], [-0.1, -0.65, 0.7, 0.68]];
  const deep = leafColor('#2f5c25'), mid = leafColor('#5d8c33'), tip = leafColor('#a3b04c');
  for (const [x, z, height, scale] of stems) {
    const base = V(x * 1.25, height, z * 1.25);
    if (at[1]) tube(plant, [V(x, 0, z), V(x * 1.1, height * 0.6, z * 1.1), base], [0.12 * scale, 0.09 * scale, 0.05 * scale], at[1], () => linear('#6f7440'));
    const leaves = { Near: 8, Mid: 6, Far: 5 }[detail];
    for (let i = 0; i < leaves; i++) {
      const tone = random.between(0.85, 1.12), young = i === 0;
      blade(plant, { base, yaw: i * 2.4 + x * 5 + random.between(-0.25, 0.25), pitch: young ? 1.45 : random.between(0.75, 1.25), droop: young ? 0.3 : random.between(1.3, 2.05), length: (young ? 1.25 : random.between(1.7, 2.15)) * scale,
        width: (young ? 0.34 : { Near: 0.74, Mid: 0.8, Far: 1.05 }[detail]) * scale, area: 'banana', segments: detail === 'Far' ? (scale > 0.8 ? 2 : 1) : at[0], folded: detail !== 'Far', fold: 0.3, light: 0.35,
        color: t => mix(mix(deep, mid, t * 2.2), tip, (t - 0.3) * 0.75).multiplyScalar(tone) });
    }
  }
  for (let i = 0; i < at[2] * 3; i++) blade(plant, { base: V(Math.cos(i * 2) * 0.35, 0, Math.sin(i * 2) * 0.35), yaw: i * 2.4, pitch: 1.1, droop: 1.6, length: 1.05, width: 0.38, area: 'ginger', segments: 2, folded: false,
    color: t => mix(deep, mid, t) });
  return plant;
}

/** A slim dark pine as they stand beside the road at Genting Sempah: level branches in tiers with light between them. */
function conifer(detail) {
  const plant = new Plant(), random = randomFrom(1010), height = 15;
  const deep = leafColor('#142c17'), mid = leafColor('#274a26'), sun = leafColor('#4f7338');
  const reach = t => 2.75 * Math.min(1, 0.72 + t * 1.6) * (1 - t) ** 0.72 + 0.16;
  const trunkRings = { Near: 5, Mid: 3, Far: 2 }[detail], sides = { Near: 7, Mid: 4, Far: 3 }[detail];
  tube(plant, Array.from({ length: trunkRings }, (_, i) => V(0, i / (trunkRings - 1) * height * 0.95, 0)), Array.from({ length: trunkRings }, (_, i) => lerp(0.28, 0.03, i / (trunkRings - 1))), sides, () => mix(DARK, PALE, 0.25));
  const crownFrom = 2.4, tone = (t, along) => mix(mix(deep, mid, along * 1.5 + t * 0.4), sun, (along - 0.35) * (0.8 + t * 0.7));
  const whorls = { Near: 21, Mid: 16, Far: 7 }[detail], branches = { Near: 9, Mid: 8, Far: 7 }[detail];
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1), y = lerp(crownFrom, height * 0.94, t);
    for (let b = 0; b < branches; b++) {
      if (t > 0.85 && b % 2) continue;
      const yaw = (b + w * 0.42 + random.between(-0.15, 0.15)) / branches * Math.PI * 2, length = reach(t) * random.between(0.8, 1.12) * { Near: 1, Mid: 1.12, Far: 1.35 }[detail], hue = random.between(0.88, 1.12);
      const widen = { Near: 0.46, Mid: 0.86, Far: 0.95 }[detail];
      blade(plant, { base: V(0, y + random.between(-0.1, 0.1), 0), yaw, pitch: detail === 'Far' ? random.between(-0.7, -0.45) : random.between(0.02, 0.2) + t * 0.5, droop: detail === 'Far' ? 0 : random.between(0.25, 0.5), length, width: Math.max(0.42, length * widen), area: 'conifer', light: 0.2,
        segments: { Near: 3, Mid: 2, Far: 1 }[detail], folded: detail === 'Near', fold: 0.5, color: along => tone(t, along).multiplyScalar(hue) });
    }
  }
  blade(plant, { base: V(0, height * 0.9, 0), yaw: 0, pitch: 1.57, droop: 0, length: height * 0.1, width: 0.6, area: 'conifer', segments: 1, folded: false, color: () => sun });
  if (detail === 'Near') blade(plant, { base: V(0, height * 0.9, 0), yaw: 1.57, pitch: 1.57, droop: 0, length: height * 0.1, width: 0.6, area: 'conifer', segments: 1, folded: false, color: () => sun });
  const core = { Near: 6, Mid: 5, Far: 4 }[detail];
  const ring = (y, radius) => Array.from({ length: core + 1 }, (_, i) => V(Math.cos(i / core * 6.2832) * radius, y, Math.sin(i / core * 6.2832) * radius));
  const levels = (detail === 'Far' ? [0, 0.45, 1] : [0, 0.25, 0.6, 1]).map(t => [lerp(crownFrom, height * 0.93, t), t === 1 ? 0.04 : reach(t) * 0.3]);
  let previous;
  levels.forEach(([y, radius], k) => {
    const row = ring(y, radius).map((p, i) => plant.vertex(p, V(p.x, 0.3, p.z), 'foliage', i / core, k / (levels.length - 1), mix(deep, mid, 0.4)));
    if (previous) for (let i = 0; i < core; i++) plant.quad(previous[i], previous[i + 1], row[i + 1], row[i]);
    previous = row;
  });
  return plant;
}

function verge(detail) {
  const plant = new Plant(), random = randomFrom(1111), near = detail === 'Near';
  const deep = leafColor('#2d5424'), mid = leafColor('#5a8433'), dry = leafColor('#a8a24a');
  const spot = (i, count, out) => V(Math.cos(i * 2.399963) * out * Math.sqrt((i + 0.5) / count), 0, Math.sin(i * 2.399963) * out * Math.sqrt((i + 0.5) / count));
  const tufts = near ? 22 : 10;
  for (let i = 0; i < tufts; i++) blade(plant, { base: spot(i, tufts, 1).setY(-0.03), yaw: random() * 6.28, pitch: random.between(1.1, 1.5), droop: 0.25, length: random.between(0.42, 0.68), width: near ? 0.55 : 0.85, area: 'grass', segments: 1, folded: false, fold: 0, light: 0.8,
    color: t => mix(mix(deep, mid, 0.25 + t), dry, t * random.between(0.1, 0.7)) });
  for (let i = 0; i < (near ? 13 : 4); i++) blade(plant, { base: spot(i, 13, 0.7), yaw: i * 2.4 + 1, pitch: random.between(0.7, 1.15), droop: 1.5, length: random.between(0.65, 0.95), width: near ? 0.3 : 0.42, area: 'frond', segments: near ? 3 : 2, folded: false, light: 0.6,
    color: t => mix(deep, mid, 0.4 + t) });
  if (near) for (let i = 0; i < 9; i++) blade(plant, { base: spot(i, 9, 0.95), yaw: i * 2.4, pitch: random.between(0.7, 1.2), droop: 1.3, length: random.between(0.35, 0.6), width: 0.2, area: 'ginger', segments: 2, folded: false, light: 0.6,
    color: t => mix(mid, dry, t * 0.4) });
  return plant;
}

// ---------------------------------------------------------------- Checks and output

const SUN = V(150, 350, -200).normalize();
/** Draws a mesh without perspective, seen from yaw and pitch, with the leaf outlines cut out. Calls paint(pixel, triangle, facing, value) for each nearer surface. */
function rasterise({ positions, uvs, indices }, pixels, { yaw, pitch = 0, perMetre }, paint) {
  const size = 24 * perMetre, depth = new Float32Array(size * size).fill(-Infinity);
  const cos = Math.cos(yaw), sin = Math.sin(yaw), rise = Math.sin(pitch), level = Math.cos(pitch);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => {
      const v = indices[i + k], x = positions[v * 3], y = positions[v * 3 + 1] - 9, z = positions[v * 3 + 2], back = z * cos - x * sin;
      return { v, x: (x * cos + z * sin + 12) * perMetre, y: (y * level - back * rise + 12) * perMetre, z: back * level + y * rise };
    });
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1e-6) continue;
    const xs = [a.x, b.x, c.x], ys = [a.y, b.y, c.y];
    for (let y = Math.max(0, Math.ceil(Math.min(...ys))); y <= Math.min(size - 1, Math.max(...ys)); y++) for (let x = Math.max(0, Math.ceil(Math.min(...xs))); x <= Math.min(size - 1, Math.max(...xs)); x++) {
      const wb = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area, wc = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area, wa = 1 - wb - wc;
      if (wa < 0 || wb < 0 || wc < 0) continue;
      const z = wa * a.z + wb * b.z + wc * c.z, at = y * size + x;
      if (z <= depth[at]) continue;
      const value = (list, width, k) => wa * list[a.v * width + k] + wb * list[b.v * width + k] + wc * list[c.v * width + k];
      const texel = (Math.min(SIZE - 1, Math.floor(value(uvs, 2, 1) * SIZE)) * SIZE + Math.min(SIZE - 1, Math.floor(value(uvs, 2, 0) * SIZE))) * 4;
      if (pixels[texel + 3] < 102) continue;
      depth[at] = z;
      paint(at, i / 3, area > 0 ? 1 : -1, value, texel);
    }
  }
  return depth;
}

/** Covered area (m2) and average lit colour of a mesh seen from the side. */
export function sideView(mesh, pixels, yaw = 0, perMetre = 14) {
  const image = [];
  const depth = rasterise(mesh, pixels, { yaw, perMetre }, (at, _, facing, value, texel) => {
    const normal = V(value(mesh.normals, 3, 0), value(mesh.normals, 3, 1), value(mesh.normals, 3, 2)).normalize().multiplyScalar(facing);
    const light = Math.max(0, normal.dot(SUN)) * 2 + 0.75 + normal.y * 0.35;
    image[at] = [0, 1, 2].map(k => decode[pixels[texel + k]] * value(mesh.colors, 3, k) * light);
  });
  const covered = depth.reduce((sum, z) => sum + (z > -Infinity), 0), color = [0, 0, 0];
  image.forEach(rgb => rgb.forEach((c, k) => { color[k] += c / covered; }));
  return { area: covered / perMetre ** 2, color };
}

/** Drops triangles that are hidden, or show too few pixels to matter, from all sides at the given pitches. */
function prune(plant, pitches = [-0.35, 0.05, 0.6], least = 3) {
  const seen = new Uint32Array(plant.triangles);
  for (const pitch of pitches) for (let k = 0; k < 6; k++) {
    const shown = [];
    rasterise(plant, texture.pixels, { yaw: k * Math.PI / 3 + pitch, pitch, perMetre: 9 }, (at, triangle) => { shown[at] = triangle; });
    shown.forEach(triangle => { seen[triangle]++; });
  }
  const kept = [...seen.keys()].filter(i => seen[i] >= least);
  const old = plant, map = new Map(), next = new Plant();
  for (const i of kept) for (let k = 0; k < 3; k++) {
    const v = old.indices[i * 3 + k];
    if (!map.has(v)) {
      map.set(v, next.positions.length / 3);
      for (const [key, width] of [['positions', 3], ['normals', 3], ['uvs', 2], ['colors', 3]]) next[key].push(...old[key].slice(v * width, v * width + width));
    }
    next.indices.push(map.get(v));
  }
  Object.assign(plant, next);
}
const VIEWS = [0, 1.05, 2.1, 3.15, 4.2, 5.25];
export const averageColor = (mesh, pixels) => VIEWS.map(yaw => sideView(mesh, pixels, yaw, 9).color)
  .reduce((sum, c) => sum.map((x, k) => x + c[k] / VIEWS.length), [0, 0, 0]);

/** Gives a simpler model the average lit colour of the detailed one, so a change of detail is not noticed. */
function matchColor(plant, target) {
  for (let pass = 0; pass < 3; pass++) {
    const own = averageColor(plant, texture.pixels), gain = target.map((c, k) => clamp(c / own[k], 0.6, 1.6));
    plant.colors = plant.colors.map((c, i) => clamp(c * gain[i % 3]));
  }
}

const top = plant => plant.positions.reduce((high, y, i) => (i % 3 === 1 ? Math.max(high, y) : high), 0);
/** Exact height for every detail; far models have no thin tips, so each is measured by itself. */
function setSize(plant, height, widest = Infinity) {
  const reach = plant.positions.reduce((far, x, i) => (i % 3 === 1 ? far : Math.max(far, Math.abs(x))), 0);
  const side = Math.min(1, widest / 2 / reach), scales = [side, height / top(plant), side];
  plant.positions = plant.positions.map((x, i) => x * scales[i % 3]);
}

const FERNS = [{ height: 4.2, seed: 440, fronds: 27, length: 2.5 }, { height: 6, seed: 550, fronds: 29, length: 2.9 }];
const PLANTS = [
  ...TREES.map(spec => ({ height: spec.height, details: ['Near', 'Mid', 'Far'], build: detail => tree(spec, detail) })),
  ...FERNS.map(spec => ({ height: spec.height, details: ['Near', 'Mid', 'Far'], build: detail => treeFern(spec, detail) })),
  { height: 2.4, details: ['Near', 'Mid', 'Far'], build: leafyShrub },
  { height: 3.5, details: ['Near', 'Mid', 'Far'], build: bananaClump },
  ...[10.6, 11].map((height, i) => ({ height, widest: 14, details: ['Mid', 'Far'], build: detail => clump(CLUMPS[i], detail) })),
  { height: 15, details: ['Near', 'Mid', 'Far'], build: conifer },
  { height: 0.7, details: ['Near', 'Mid'], build: verge },
];

const round = (values, step) => Float32Array.from(values, x => Math.round(x / step) * step);

/** All models by node name, plus the raw atlas pixels (sRGB, RGBA). */
export function growRainforest() {
  const meshes = {};
  PLANTS.forEach(({ height, widest, details, build }, variant) => {
    let target;
    for (const detail of details) {
      const plant = build(detail);
      setSize(plant, height, widest);
      if (target) matchColor(plant, target); else target = averageColor(plant, texture.pixels);
      meshes[`${detail}_${variant}`] = { positions: round(plant.positions, 1 / 1024), normals: round(plant.normals, 1 / 128), uvs: round(plant.uvs, 1 / 4096),
        colors: Uint8Array.from(plant.colors, c => Math.round(c * 255)), indices: plant.indices };
    }
  });
  return { meshes, pixels: texture.pixels };
}

export const atlasImage = pixels => sharp(pixels, { raw: { width: SIZE, height: SIZE, channels: 4 } });

export async function writeRainforest(output) {
  const { meshes, pixels } = growRainforest(), glb = createGlb();
  const material = glb.addMaterial({ name: 'Rainforest', doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.4,
    pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.9, baseColorTexture: { index: 0 } } });
  for (const [name, mesh] of Object.entries(meshes)) glb.addNode({ name, mesh: glb.addMesh({ name, ...mesh, material }) });
  const { gltf, views } = glb.build();
  const image = await atlasImage(pixels).webp({ quality: 84, alphaQuality: 90, exact: true, effort: 6 }).toBuffer();
  views.push(image);
  gltf.bufferViews.push({ buffer: 0, byteLength: image.length });
  Object.assign(gltf, { images: [{ name: 'Rainforest', mimeType: 'image/webp', bufferView: views.length - 1 }], extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], textures: [{ sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } }] });
  await fs.mkdir(path.dirname(output), { recursive: true });
  await splitAtlas(path.dirname(output), 'rainforest', gltf.images[0], views, 2);
  const bytes = await writeGlb(output, gltf, views);
  for (const [name, mesh] of Object.entries(meshes)) console.log(`${name.padEnd(8)} ${mesh.indices.length / 3} triangles`);
  console.log(`${output}: ${(bytes / 1024).toFixed(0)} KiB, texture ${(image.length / 1024).toFixed(0)} KiB`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await writeRainforest(OUTPUT);
