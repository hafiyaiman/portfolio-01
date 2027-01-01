// Draws the surfaces of the cockpit: grained plastic and leather, woven fabric, carpet. Each has a light-and-dark picture and its relief, and repeats without a seam.
// Usage, from the root of the repo: node components/game/cockpit/build-textures.mjs
import sharp from 'sharp';

const SIZE = 512;
let seed = 7;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const wrap = value => ((value % SIZE) + SIZE) % SIZE;

/** Pebbles of many shapes with thin valleys between them, as pressed into plastic and leather. */
function grain(cells) {
  const step = SIZE / cells, points = Array.from({ length: cells * cells }, (_, i) => [(i % cells + random()) * step, (Math.floor(i / cells) + random()) * step, 0.7 + 0.3 * random()]);
  return (x, y) => {
    const cx = Math.floor(x / step), cy = Math.floor(y / step);
    let first = Infinity, second = Infinity, high = 1;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const [px, py, h] = points[((cy + j + cells) % cells) * cells + (cx + i + cells) % cells];
      let dx = Math.abs(px - x), dy = Math.abs(py - y);
      dx = Math.min(dx, SIZE - dx); dy = Math.min(dy, SIZE - dy);
      const d = Math.hypot(dx, dy);
      if (d < first) { second = first; first = d; high = h; } else if (d < second) second = d;
    }
    const edge = Math.min(1, (second - first) / (step * 0.42));
    return high * edge * (2 - edge);
  };
}
/** Threads over and under each other, two and two. */
function weave(threads) {
  const step = SIZE / threads, fuzz = Float32Array.from({ length: SIZE * SIZE }, random);
  return (x, y) => {
    const i = Math.floor(x / step), j = Math.floor(y / step), u = x / step - i - 0.5, v = y / step - j - 0.5, over = (i + j) % 4 < 2;
    const round = over ? Math.sqrt(Math.max(0, 1 - 4 * u * u)) : Math.sqrt(Math.max(0, 1 - 4 * v * v)), along = over ? v : u;
    return 0.85 * round * (1 - 0.5 * along * along * 4 * 0.6) + 0.15 * fuzz[y * SIZE + x];
  };
}
/** Short loose fibres that lie every way. */
function carpet() {
  const height = new Float32Array(SIZE * SIZE);
  for (let n = 0; n < 26000; n++) {
    const x = random() * SIZE, y = random() * SIZE, a = random() * 6.283, top = 0.3 + 0.7 * random(), long = 7 + 9 * random();
    for (let t = 0; t < long; t += 0.5) for (const aside of [-0.7, 0, 0.7]) {
      const at = Math.floor(wrap(y + Math.sin(a + t * 0.05) * t + Math.cos(a) * aside)) * SIZE + Math.floor(wrap(x + Math.cos(a + t * 0.05) * t - Math.sin(a) * aside));
      height[at] = Math.max(height[at], top * (aside ? 0.7 : 1));
    }
  }
  return (x, y) => height[y * SIZE + x];
}

for (const [name, heightAt, depth, dark] of [['grain', grain(56), 3, 0.62], ['weave', weave(64), 2.2, 0.5], ['carpet', carpet(), 2.2, 0.35]]) {
  const height = Float32Array.from({ length: SIZE * SIZE }, (_, i) => heightAt(i % SIZE, Math.floor(i / SIZE)));
  const color = Buffer.alloc(SIZE * SIZE * 3), relief = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x, at = (dx, dy) => height[wrap(y + dy) * SIZE + wrap(x + dx)];
    color.fill(Math.round(255 * (dark + (1 - dark) * height[i])), i * 3, i * 3 + 3);
    // The picture counts down, its relief up.
    const nx = (at(-1, 0) - at(1, 0)) * depth / 2, ny = (at(0, 1) - at(0, -1)) * depth / 2, long = Math.hypot(nx, ny, 1);
    [nx, ny, 1].forEach((value, k) => { relief[i * 3 + k] = Math.round(127.5 + 127.5 * value / long); });
  }
  const raw = { raw: { width: SIZE, height: SIZE, channels: 3 } };
  for (const [kind, data] of [['', color], ['-relief', relief]]) {
    const { size } = await sharp(data, raw).webp({ quality: 82 }).toFile(`public/models/cockpit/${name}${kind}.webp`);
    console.log(`${name}${kind}.webp: ${(size / 1024).toFixed(0)} KiB`);
  }
}
