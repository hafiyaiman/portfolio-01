// Paints the tiling ground texture. Run: node scripts/build-ground-texture.mjs
// R forest undergrowth (below 0.38 leaf litter, above it ferns and leaves), G short grass and moss,
// B canopy height, A asphalt (0.5 plain, below 0.3 cracks). The tile sizes match worldMaterials.ts.
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { halfGround } from './lib/textureTiers.mjs';

const SIZE = 1024;
const OUTPUT = new URL('../public/maps/genting/scenery/ground.webp', import.meta.url);
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const wrap = i => i & (SIZE - 1);

function random(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** Tiling value noise, 0-1, with `cells` cells along each side. */
function noise(seed, cells) {
  const next = random(seed), grid = Float32Array.from({ length: cells * cells }, next);
  return (x, y) => {
    const u = x / SIZE * cells, v = y / SIZE * cells, i = Math.floor(u), j = Math.floor(v);
    const at = (a, b) => grid[((b % cells + cells) % cells) * cells + (a % cells + cells) % cells];
    const s = smooth(u - i), t = smooth(v - j);
    return mix(mix(at(i, j), at(i + 1, j), s), mix(at(i, j + 1), at(i + 1, j + 1), s), t);
  };
}

/** Calls paint(index, along -1..1, across -1..1) for each pixel in a rotated box. */
function box(x, y, angle, halfLength, halfWidth, paint) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const rx = Math.abs(c) * halfLength + Math.abs(s) * halfWidth + 1, ry = Math.abs(s) * halfLength + Math.abs(c) * halfWidth + 1;
  for (let j = Math.floor(y - ry); j <= y + ry; j++) for (let i = Math.floor(x - rx); i <= x + rx; i++) {
    const along = ((i - x) * c + (j - y) * s) / halfLength, across = ((j - y) * c - (i - x) * s) / halfWidth;
    if (Math.abs(along) <= 1 && Math.abs(across) <= 1) paint(wrap(j) * SIZE + wrap(i), along, across);
  }
}

/** A pointed leaf, lighter to the tip on one half, with a dark midrib. */
function leaf(target, x, y, angle, length, width, value) {
  box(x, y, angle, length / 2, width / 2, (index, along, across) => {
    if (Math.abs(across) > Math.sqrt(1 - along * along) * (1 - 0.35 * along)) return;
    const rib = width > 6 && Math.abs(across) < 1.6 / width ? 0.82 : 1;
    target[index] = value * rib * (0.93 + 0.09 * along + 0.08 * Math.sign(across));
  });
}

function blur(source, radius) {
  let from = source, to = new Float32Array(source.length);
  for (const step of [1, SIZE]) {
    for (let line = 0; line < SIZE; line++) {
      const at = i => step === 1 ? line * SIZE + wrap(i) : wrap(i) * SIZE + line;
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += from[at(i)];
      for (let i = 0; i < SIZE; i++) {
        to[at(i)] = sum / (2 * radius + 1);
        sum += from[at(i + radius + 1)] - from[at(i - radius)];
      }
    }
    [from, to] = [to, new Float32Array(source.length)];
  }
  return from;
}

function undergrowth() {
  const next = random(11), between = (a, b) => a + (b - a) * next();
  const litter = new Float32Array(SIZE * SIZE).fill(0.05), plants = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < 15000; i++) {
    const length = between(8, 19);
    leaf(litter, between(0, SIZE), between(0, SIZE), between(0, 7), length, length * between(0.3, 0.5), between(0.1, 0.35));
  }
  const cover = noise(12, 5);
  const plant = (count, draw) => {
    for (let i = 0; i < count; i++) {
      const x = between(0, SIZE), y = between(0, SIZE);
      if (cover(x, y) > between(0.2, 0.65)) draw(x, y, i / count);
    }
  };
  plant(1500, (x, y, age) => {
    for (let k = 0, count = between(3, 7); k < count; k++) {
      const angle = between(0, 7), length = between(9, 20);
      leaf(plants, x + Math.cos(angle) * length * 0.6, y + Math.sin(angle) * length * 0.6, angle, length, length * between(0.4, 0.62), between(0.42, 0.72) + age * 0.08);
    }
  });
  plant(400, (x, y, age) => {
    const fronds = Math.round(between(8, 13)), turn = between(0, 7), reach = between(36, 80);
    for (let k = 0; k < fronds; k++) {
      const angle = turn + k / fronds * Math.PI * 2 + between(-0.2, 0.2), bend = between(-0.5, 0.5), length = reach * between(0.75, 1.1);
      const light = 0.42 + age * 0.1 + between(-0.03, 0.14);
      for (let t = 0.1; t < 1; t += 2.9 / length) {
        const heading = angle + bend * t, px = x + Math.cos(angle + bend * t / 2) * length * t, py = y + Math.sin(angle + bend * t / 2) * length * t;
        const span = length * 0.19 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) + 2;
        for (const side of [-1, 1]) {
          const out = heading + side * 1.15;
          leaf(plants, px + Math.cos(out) * span / 2, py + Math.sin(out) * span / 2, out, span, 2.9, (light + 0.38 * t * t) * (side > 0 ? 1.05 : 0.93));
        }
      }
    }
  });
  const shade = blur(plants.map(v => v > 0 ? 1 : 0), 7);
  return litter.map((v, i) => plants[i] || v * (1 - 0.6 * shade[i]));
}

function grass() {
  const next = random(21), between = (a, b) => a + (b - a) * next();
  const patch = noise(22, 9), moss = noise(24, 70), mossFine = noise(25, 190);
  const result = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) result[y * SIZE + x] = 0.1 + 0.17 * moss(x, y) + 0.1 * mossFine(x, y) + 0.06 * next();
  for (let i = 0; i < 52000; i++) {
    const x = between(0, SIZE), y = between(0, SIZE), growth = patch(x, y);
    if (growth < between(0.1, 0.5)) continue;
    leaf(result, x, y, between(0, 7), between(7, 11 + growth * 11), 2.7, between(0.32, 0.6) + growth * 0.38 * i / 52000);
  }
  return result;
}

function canopy() {
  const next = random(31), between = (a, b) => a + (b - a) * next();
  const height = new Float32Array(SIZE * SIZE), leaves = noise(32, 340), clusters = noise(33, 110);
  const dome = (x, y, radius, base, rise, flat) => {
    const r = Math.ceil(radius);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const d = (i * i + j * j) / (radius * radius);
      if (d >= 1) continue;
      const index = wrap(Math.round(y) + j) * SIZE + wrap(Math.round(x) + i);
      height[index] = Math.max(height[index], base + rise * (1 - d) ** flat);
    }
  };
  const crowns = [];
  for (let tries = 0; tries < 14000; tries++) {
    const crown = { x: between(0, SIZE), y: between(0, SIZE), radius: 24 + 48 * next() ** 1.7 };
    const gap = (a, b) => { const d = Math.abs(a - b); return Math.min(d, SIZE - d); };
    if (crowns.every(c => Math.hypot(gap(c.x, crown.x), gap(c.y, crown.y)) > (c.radius + crown.radius) * 0.7)) crowns.push(crown);
  }
  for (const { x, y, radius } of crowns) {
    const base = between(0.1, 0.24) + radius / 420;
    dome(x, y, radius, base, 0.4, 0.6);
    for (let k = 0, count = Math.round(radius * 0.75); k < count; k++) {
      const angle = k * 2.39996 + between(-0.3, 0.3), out = Math.sqrt((k + 0.5) / count) * 0.92;
      const top = base + 0.4 * (1 - out * out) ** 0.6;
      dome(x + Math.cos(angle) * out * radius, y + Math.sin(angle) * out * radius, between(8, 14), top - 0.03, between(0.09, 0.17), 0.5);
    }
  }
  return height.map((h, i) => {
    const x = i % SIZE, y = Math.floor(i / SIZE);
    return h * (0.87 + 0.11 * leaves(x, y) + 0.13 * clusters(x, y));
  });
}

function asphalt() {
  const next = random(41), between = (a, b) => a + (b - a) * next();
  const wear = noise(42, 14), result = new Float32Array(SIZE * SIZE).fill(0.46);
  for (let i = 0; i < 90000; i++) {
    const size = between(2, 4.6), value = 0.5 + (next() ** 2) * (next() < 0.5 ? -0.16 : 0.3);
    leaf(result, between(0, SIZE), between(0, SIZE), between(0, 7), size, size * 0.8, value);
  }
  for (let i = 0; i < result.length; i++) result[i] += 0.1 * (wear(i % SIZE, Math.floor(i / SIZE)) - 0.5);
  const crack = (x, y, heading, length, width, branches) => {
    const main = heading;
    for (let t = 0; t < length; t += 1.5) {
      heading += between(-0.3, 0.3) + (main - heading) * 0.12;
      x += Math.cos(heading) * 1.5; y += Math.sin(heading) * 1.5;
      const w = width * (1 - 0.6 * t / length);
      box(x, y, heading, 1.7, w, (index, _, across) => { result[index] = Math.min(result[index], mix(0.12, 0.36, across * across)); });
      if (branches && next() < 0.008) crack(x, y, heading + (next() < 0.5 ? -1 : 1) * between(0.6, 1.3), length * between(0.2, 0.5), width * 0.75, branches - 1);
    }
  };
  for (let i = 0; i < 5; i++) crack(between(0, SIZE), between(0, SIZE), between(0, 7), between(350, 750), 1.7, 2);
  return result;
}

export function paintGround() {
  // Coarser steps where the eye cannot see them keep the lossless file small.
  const channels = [[undergrowth(), 32], [grass(), 24], [canopy(), 48], [asphalt(), 24]];
  const pixels = Buffer.alloc(SIZE * SIZE * 4);
  channels.forEach(([values, steps], channel) => {
    for (let i = 0; i < values.length; i++) pixels[i * 4 + channel] = Math.round(Math.round(clamp(values[i], channel === 3 ? 0.08 : 0) * steps) / steps * 255);
  });
  return pixels;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const image = await sharp(paintGround(), { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
  await fs.mkdir(new URL('.', OUTPUT), { recursive: true });
  await fs.writeFile(OUTPUT, image);
  await fs.writeFile(new URL('ground-base.webp', OUTPUT), await halfGround(image));
  console.log(`ground.webp ${image.length} bytes`);
}
