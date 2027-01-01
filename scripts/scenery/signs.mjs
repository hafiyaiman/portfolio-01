// Sign faces and surface tiles for the roadside, packed into one texture.
import sharp from 'sharp';

export const ATLAS_SIZE = 2048, ATLAS_MAX_HEIGHT = 4096;
const GUTTER = 8;
const YELLOW = '#f2b705', GREEN = '#00643c', BLUE = '#0b4a93', INK = '#151614', PAPER = '#f4f3ea', RED = '#c3161c';

const text = (body, x, y, size, { fill = PAPER, anchor = 'middle', spacing = 0 } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-family="Bahnschrift, Arial Narrow, Arial, sans-serif" font-weight="bold" letter-spacing="${spacing}">${body}</text>`;
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const mirror = (body, size = 256) => `<g transform="translate(${size} 0) scale(-1 1)">${body}</g>`;

// Yellow diamond warnings. The face is drawn upright; the sign mesh cuts out the diamond.
const stroke = (d, width = 21) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"/>`;
const fill = d => `<path d="${d}" fill="${INK}"/>`;
const car = `${fill('M-38 12 V-6 L-22 -9 L-10 -25 H18 L30 -8 L40 -5 V12 Z')}<circle cx="-20" cy="13" r="9" fill="${INK}" stroke="${YELLOW}" stroke-width="3"/><circle cx="22" cy="13" r="9" fill="${INK}" stroke="${YELLOW}" stroke-width="3"/><path d="M-6 -20 H4 V-10 H-13 Z M9 -20 H16 L23 -10 H9 Z" fill="${YELLOW}"/>`;
const climb = `${fill('M58 180 H198 V124 Z')}<g transform="translate(124 126) rotate(-21.8) scale(1.12)">${car}</g>`;
const PICTOGRAMS = {
  bendRight: stroke('M100 194 V118 H146') + fill('M140 84 L190 118 L140 152 Z'),
  hairpinRight: stroke('M92 196 V104 A32 32 0 0 1 156 104 V136') + fill('M122 130 H190 L156 180 Z'),
  windingRight: stroke('M108 202 V176 C108 150 150 152 150 126 C150 100 108 104 108 84') + fill('M76 88 H140 L108 40 Z'),
  climb,
  descent: mirror(climb),
  slippery: `<g transform="translate(128 92) rotate(12)">${fill('M-40 26 V-4 L-27 -34 H27 L40 -4 V26 H26 V14 H-26 V26 Z')}<path d="M-22 -27 H22 L29 -7 H-29 Z" fill="${YELLOW}"/></g>`
    + stroke('M96 204 C78 186 112 172 96 152 C88 142 90 136 94 130', 11) + stroke('M156 204 C138 186 172 172 156 152 C148 142 150 136 154 130', 11),
  rocks: fill('M74 196 V158 L98 146 L92 116 L122 100 L118 72 L142 44 L146 196 Z')
    + fill('M160 92 l14 -8 l12 10 l-4 15 l-16 2 z M164 134 l17 -6 l12 12 l-6 16 l-18 -2 z M156 176 l20 -10 l16 14 l-4 16 h-30 z'),
  fog: `<g transform="translate(128 100) scale(1.25)">${car}</g>` + [144, 164, 184].map((y, i) => stroke(`M${66 + i * 14} ${y} q15 -13 31 0 t31 0 t31 0${i < 2 ? ' t31 0' : ''}`, 9)).join(''),
};
const diamond = art => svg(256, 256, `<rect width="256" height="256" fill="${YELLOW}"/><path d="M128 13 L243 128 L128 243 L13 128 Z" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><g transform="translate(128 126) scale(0.88) translate(-128 -126)">${art}</g>`);

const warning = (w, h, lines, size) => svg(w, h, `<rect width="${w}" height="${h}" fill="${YELLOW}"/><rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="9" fill="none" stroke="${INK}" stroke-width="5"/>${
  lines.map((line, i) => text(line, w / 2, h / 2 + size * (0.36 + (i - (lines.length - 1) / 2) * 1.08), size, { fill: INK })).join('')}`);

const ARROWS = {
  ahead: 'M0 -34 L27 -4 H10 V34 H-10 V-4 H-27 Z',
  left: 'M-34 0 L-4 -27 V-10 H34 V10 H-4 V27 Z',
  right: 'M34 0 L4 -27 V-10 H-34 V10 H4 V27 Z',
};
/** Arrow of a road that turns by `degrees` to the right, negative to the left: up, round the bend and on. */
function bentArrow(degrees, x, y, scale) {
  const turn = Math.abs(degrees) * Math.PI / 180, radius = 15, points = [[0, 0]];
  const go = (angle, length) => { const [px, py] = points.at(-1); points.push([px + Math.sin(angle) * length, py - Math.cos(angle) * length]); };
  go(0, 22 + 16 * Math.max(0, 1 - turn));
  const steps = Math.max(1, Math.ceil(turn / 0.2));
  for (let i = 0; i < steps; i++) go(turn * (i + 0.5) / steps, radius * turn / steps);
  go(turn, 6);
  const [ex, ey] = points.at(-1), at = (along, aside) => [ex + Math.sin(turn) * along + Math.cos(turn) * aside, ey - Math.cos(turn) * along + Math.sin(turn) * aside], head = [at(0, -20), at(24, 0), at(0, 20)];
  const all = [...points, ...head], middle = k => (Math.min(...all.map(p => p[k])) + Math.max(...all.map(p => p[k]))) / 2, path = list => `M${list.map(p => p.map(v => v.toFixed(1)).join(' ')).join(' L')}`;
  return `<g transform="translate(${x} ${y}) scale(${degrees < 0 ? -scale : scale} ${scale}) translate(${-middle(0)} ${-middle(1)})"><path d="${path(points)}" fill="none" stroke="${PAPER}" stroke-width="14" stroke-linejoin="round"/><path d="${path(head)} Z" fill="${PAPER}"/></g>`;
}
const arrow = (direction, x, y, scale = 1) => typeof direction === 'number' ? bentArrow(direction, x, y, scale)
  : `<path d="${ARROWS[direction]}" transform="translate(${x} ${y}) scale(${scale})" fill="${PAPER}"/>`;
const board = (w, h, color, body) => svg(w, h, `<rect width="${w}" height="${h}" fill="${color}"/><rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="16" fill="none" stroke="${PAPER}" stroke-width="5"/>${body}`);

const LETTERS = 44, MARGIN = 36, GAP = 36;
/** Width of each character of a guide sign, measured from the font that draws it. */
const ADVANCE = new Map(await Promise.all([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789. '].map(async letter => {
  const inked = async body => (await sharp(svg(1400, 90, text(body, 20, 60, LETTERS, { anchor: 'start' }))).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 0 }).toBuffer({ resolveWithObject: true })).info.width;
  // Between other letters, because several spaces in a row count as one.
  return [letter, (await inked(`H${`${letter}H`.repeat(20)}`) - await inked('H'.repeat(21))) / 20];
})));
const textWidth = body => [...body].reduce((sum, letter) => sum + ADVANCE.get(letter), 0);

/** Guide sign: rows of { place, distance } with the distance, or { place, direction } with an arrow: ahead, left, right or degrees to the right. */
export const guideSize = rows => [Math.max(480, ...rows.map(({ place, distance }) => Math.ceil((distance ? MARGIN + textWidth(place) + GAP + textWidth(distance) : 98 + textWidth(place)) + MARGIN))), 46 + rows.length * 66];
export function drawGuide(rows) {
  const [w, h] = guideSize(rows);
  return board(w, h, GREEN, rows.map(({ place, distance, direction }, i) => {
    const y = 56 + i * 66;
    return distance ? text(place, MARGIN, y + 16, LETTERS, { anchor: 'start' }) + text(distance, w - MARGIN, y + 16, LETTERS, { anchor: 'end' })
      : arrow(direction, 58, y, 0.72) + text(place, 98, y + 16, LETTERS, { anchor: 'start' });
  }).join(''));
}
const service = (icon, title, place) => board(256, 320, BLUE, `<rect x="58" y="30" width="140" height="140" rx="10" fill="${PAPER}"/>${icon}${
  title.map((line, i) => text(line, 128, 210 + i * 33, 31)).join('')}${text(place, 128, 292, 32, { fill: '#ffe28a' })}`);
const blue = d => `<path d="${d}" fill="${BLUE}"/>`;

const limit = value => svg(192, 192, `<rect width="192" height="192" fill="${RED}"/><circle cx="96" cy="96" r="66" fill="${PAPER}"/>${text(value, 96, 130, 92, { fill: INK, spacing: -3 })}`);
const chevron = svg(192, 240, `<rect width="192" height="240" fill="${YELLOW}"/><path d="M40 22 H102 L158 120 L102 218 H40 L96 120 Z" fill="${INK}"/>`);

/** Painted face in the style of the older KilometrePosts.tsx, with the distance from Genting Sempah. */
export function kilometrePostSvg(post) {
  const rows = post.major ? [['PUNCAK', post.summitKm], ['SEMPAH', post.km]] : [['SEMPAH', post.km]];
  const panels = rows.map(([name, distance], i) => {
    const y = 122 + i * 134;
    return `<rect x="17" y="${y}" width="222" height="55" fill="#07568b"/><text x="128" y="${y + 37}" font-size="29" fill="white">${name}</text>
      <rect x="17" y="${y + 61}" width="222" height="61" fill="#07568b"/><text x="128" y="${y + 107}" font-size="46" fill="white">${distance}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="512" viewBox="0 0 256 512"><rect width="256" height="512" fill="#edece4"/>
    <g font-family="Bahnschrift, sans-serif" font-weight="bold" text-anchor="middle">
      <path d="M128 20 L180 40 L180 83 L128 102 L76 83 L76 40 Z" fill="#ebbd39" stroke="#262923" stroke-width="4"/><text x="128" y="74" font-size="31" fill="#181c1a">GH1</text>${panels}
      <rect x="89" y="441" width="78" height="44" fill="#b2b3aa" stroke="#535851" stroke-width="2"/><text x="128" y="473" font-size="29" fill="#222622">${post.km}</text>
      <text x="128" y="506" font-size="12" fill="#606559" letter-spacing="2">JALAN GENTING</text></g></svg>`;
}

// Surface tiles painted with seeded value noise.
export function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), s = t => t * t * (3 - 2 * t), u = s(x - ix), v = s(y - iy);
  const top = hash(ix, iy, seed) * (1 - u) + hash(ix + 1, iy, seed) * u, low = hash(ix, iy + 1, seed) * (1 - u) + hash(ix + 1, iy + 1, seed) * u;
  return top * (1 - v) + low * v;
}
/** Noise in squares of `size` pixels that repeats after `nx` by `ny` of them, for tiles that are laid side by side. */
function repeating(x, y, size, nx, ny, seed) {
  const u = x / size, v = y / size, ix = Math.floor(u), iy = Math.floor(v), s = t => t * t * (3 - 2 * t), a = s(u - ix), b = s(v - iy);
  const at = (i, j) => hash((i % nx + nx) % nx, (j % ny + ny) % ny, seed);
  return (at(ix, iy) * (1 - a) + at(ix + 1, iy) * a) * (1 - b) + (at(ix, iy + 1) * (1 - a) + at(ix + 1, iy + 1) * a) * b;
}
const fbm = (x, y, seed) => noise(x, y, seed) * 0.5 + noise(x * 2.1, y * 2.1, seed + 1) * 0.28 + noise(x * 4.3, y * 4.3, seed + 2) * 0.22;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
const step = (from, to, x) => { const t = Math.max(0, Math.min(1, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
const CLEAN = rgb('#b3b3a6'), STAIN = rgb('#6d7264'), ALGAE = rgb('#3c4433'), MOSS = rgb('#5f7434');
const LEAF = [rgb('#1c4022'), rgb('#35682c'), rgb('#7ba03c'), rgb('#a8a24a')], SOIL = rgb('#6a4a31');

function paint(w, h, color) {
  const data = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) color(x, y).forEach((v, i) => { data[(y * w + x) * 3 + i] = Math.max(0, Math.min(255, Math.round(v))); });
  return sharp(data, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}
const grain = (x, y, seed) => (hash(x, y, seed) - 0.5) * 13;
function concrete(x, y, seed, height) {
  const streak = step(0.5, 0.86, fbm(x / 13, y / 170, seed + 7)) * (1 - 0.45 * y / height);
  let c = mix(CLEAN, STAIN, 0.75 * step(0.42, 0.78, fbm(x / 46, y / 46, seed)) + 0.12);
  c = mix(c, ALGAE, streak * 0.72);
  return c.map(v => v + grain(x, y, seed));
}
function grass(x, y, seed, light = 0) {
  const clump = fbm(x / 21, y / 25, seed), blade = noise(x / 2.2, y / 10, seed + 5) * 0.62 + noise(x / 4.5 + y / 9, y / 13, seed + 6) * 0.38;
  const tone = clump * 0.75 + blade * 0.62 - 0.32 + light;
  const c = tone < 0.4 ? mix(LEAF[0], LEAF[1], tone / 0.4) : tone < 0.8 ? mix(LEAF[1], LEAF[2], (tone - 0.4) / 0.4) : mix(LEAF[2], LEAF[3], (tone - 0.8) / 0.3);
  return c.map(v => v + grain(x, y, seed) * 0.6);
}
const wall = seed => paint(496, 200, (x, y) => {
  let c = concrete(x, y, seed, 200);
  if (x % 248 < 3 || Math.abs(y - 100) < 1.5) c = c.map(v => v * 0.66);
  for (const hx of [70, 194, 318, 442]) {
    const dx = x - hx - (noise(y / 22, hx, seed) - 0.5) * 9, dy = y - 66, r = Math.hypot(x - hx, dy);
    if (dy > 0) c = mix(c, hash(hx, 1, seed) > 0.5 ? [58, 47, 34] : ALGAE, (1 - step(3, 13 + dy * 0.1, Math.abs(dx))) * (0.9 - dy / 220));
    if (r < 15) c = r < 10 ? [22, 23, 20] : [150, 150, 138];
  }
  c = mix(c, MOSS, step(0.5, 1.05, fbm(x / 26, y / 20, seed + 30) + grain(x, y, 8) * 0.012 + step(120, 200, y) * 0.32 + step(22, 0, y) * 0.3) * 0.85);
  return c;
});

/** A clipped shrub seen from close by: small pointed leaves, darker ones below lighter ones. They run on over the edges. */
function drawLeaves(size) {
  const COUNT = 1100, SHADES = ['#1c3514', '#28491a', '#345c20', '#437027', '#578430', '#6f9a3a'], leaves = [];
  for (let i = 0; i < COUNT; i++) {
    const x = hash(i, 1, 701) * size, y = hash(i, 2, 701) * size, long = 7 + hash(i, 3, 701) * 5, wide = long * 0.42, turn = hash(i, 4, 701) * 360, shade = SHADES[Math.min(5, Math.floor(i / COUNT * 5 + hash(i, 5, 701) * 1.6))];
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) if (Math.abs(x + dx - size / 2) < size / 2 + 14 && Math.abs(y + dy - size / 2) < size / 2 + 14)
      leaves.push(`<g transform="translate(${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}) rotate(${turn.toFixed(0)})"><path d="M${-long} 0 Q0 ${-wide * 1.7} ${long} 0 Q0 ${wide * 1.7} ${-long} 0 Z" fill="${shade}"/><path d="M${-long * 0.8} 0 H${long * 0.8}" stroke="#c5d88a" stroke-opacity="0.22" stroke-width="1"/></g>`);
  }
  return svg(size, size, `<rect width="${size}" height="${size}" fill="#101f0c"/>${leaves.join('')}`);
}
const LEAVES = [248, 248, () => sharp(drawLeaves(248)).png().toBuffer()];
/** Where a place lies among points strewn over `nx` by `ny` fields: distance to the nearest and to the second nearest, the way from the nearest, and a seed of its own. The pattern repeats. */
function stones(x, y, wide, high, nx, ny, seed, squash = 1) {
  let first = Infinity, second = Infinity, nearest;
  for (let i = Math.floor(x / wide) - 1; i <= x / wide + 1; i++) for (let j = Math.floor(y / high) - 1; j <= y / high + 1; j++) {
    const column = (i + nx) % nx, row = (j + ny) % ny, dx = (x - (i + 0.2 + 0.6 * hash(column, row, seed)) * wide) * squash, dy = y - (j + 0.2 + 0.6 * hash(column, row, seed + 1)) * high, away = Math.hypot(dx, dy);
    if (away < first) { second = first; first = away; nearest = { column, row, dx, dy }; } else second = Math.min(second, away);
  }
  return { first, second, ...nearest, own: hash(nearest.column, nearest.row, seed + 2) };
}
// Rubble laid in mortar: each stone is the area nearest to its middle.
const RUBBLE = [248, 120, () => paint(248, 120, (x, y) => {
  const { first, second, own } = stones(x, y, 31, 24, 8, 5, 611, 0.8);
  const face = mix([92, 88, 80], [150, 143, 130], own).map(v => v * (0.82 + 0.3 * repeating(x, y, 8, 31, 15, 614)));
  return mix([44, 43, 39], face, step(1.2, 4, second - first)).map(v => v + grain(x, y, 615));
})];
/** A cut in weathered granite: broken blocks, each leaning its own way, in light from above; grey to rust-brown, with cracks, and moss on what faces up. */
const ROCK = [248, 248, () => {
  const SIZE = 248, wrap = v => (v % SIZE + SIZE) % SIZE, soft = (x, y, n, seed) => repeating(x, y, SIZE / n, n, n, seed);
  const height = new Float32Array(SIZE * SIZE), split = new Float32Array(SIZE * SIZE);
  /** One layer of blocks: how far its faces stand out, and how close the nearest crack is. */
  const blocks = (x, y, nx, ny, seed, lean) => {
    const { dx, dy, first, second, column, row, own } = stones(x, y, SIZE / nx, SIZE / ny, nx, ny, seed, 1.5);
    return [(own - 0.5) * 9 * lean + (hash(column, row, seed + 3) - 0.5) * dx * lean + (hash(column, row, seed + 4) - 0.35) * dy * lean, second - first];
  };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = wrap(x + (soft(x, y, 10, 701) - 0.5) * 16 + (soft(x, y, 40, 702) - 0.5) * 3), v = wrap(y + (soft(x, y, 10, 703) - 0.5) * 16 + (soft(x, y, 40, 704) - 0.5) * 3);
    const [big, crack] = blocks(u, v, 5, 4, 711, 1), [mid] = blocks(u, v, 11, 9, 721, 0.8), [small] = blocks(u, v, 24, 20, 731, 0.6);
    height[y * SIZE + x] = big + mid + small + soft(x, y, 31, 741) * 3.4 + soft(x, y, 62, 742) * 1.7 + soft(x, y, 124, 743) * 0.9;
    split[y * SIZE + x] = crack;
  }
  return paint(SIZE, SIZE, (x, y) => {
    const at = (i, j) => height[wrap(y + j) * SIZE + wrap(x + i)], lean = v => Math.max(-0.75, Math.min(0.75, v / 2)), across = lean(at(1, 0) - at(-1, 0)), down = lean(at(0, 1) - at(0, -1));
    const light = (0.62 + 0.62 * down - 0.3 * across) / Math.hypot(1, across, down), rust = step(0.42, 0.74, soft(x, y, 4, 751) * 0.62 + soft(x, y, 16, 752) * 0.38);
    const crack = step(0, 3, split[y * SIZE + x] + soft(x, y, 12, 753) * 3.4), face = mix(mix([158, 153, 143], [150, 112, 78], rust * 0.7), [92, 88, 80], 0.55 * step(0.5, 0.8, soft(x, y, 9, 754)));
    const moss = step(0.55, 0.74, soft(x, y, 7, 755) * 0.6 + soft(x, y, 31, 756) * 0.4 + 0.12 * Math.min(1, down)) * 0.55;
    return mix(face, [92, 102, 62], moss).map(v => v * Math.max(0.25, Math.min(1.25, 0.34 + light)) * (0.6 + 0.4 * crack) + grain(x, y, 761));
  });
}];

const SURFACES = {
  leaves: LEAVES, rubble: RUBBLE, rock: ROCK,
  wall0: [496, 200, () => wall(5)], wall1: [496, 200, () => wall(29)],
  beam: [248, 56, () => paint(248, 56, (x, y) => mix(concrete(x, y * 2, 61, 112), MOSS, step(0.5, 0.95, fbm(x / 19, y / 14, 77)) * 0.75))],
  beamDown: [56, 248, () => paint(56, 248, (x, y) => mix(concrete(x, y, 68, 248), MOSS, step(0.5, 0.95, fbm(x / 16, y / 21, 79)) * 0.7))],
  concrete: [120, 120, () => paint(120, 120, (x, y) => concrete(x, y, 91, 120))],
  drain: [120, 248, () => paint(120, 248, (x, y) => {
    const litter = step(0.6, 0.7, fbm(x / 9, y / 9, 17)), c = mix(ALGAE, [30, 32, 27], step(0, 60, Math.min(x, 119 - x)));
    return mix(c, mix(rgb('#7d5a3a'), LEAF[3], hash(x >> 3, y >> 3, 3)), litter * 0.65).map(v => v + grain(x, y, 4));
  })],
  turf: [248, 248, () => paint(248, 248, (x, y) => mix(grass(x, y, 201, 0.04), SOIL, step(0.66, 0.78, fbm(x / 30, y / 30, 210)) * 0.5))],
  metal: [56, 248, () => paint(56, 248, (x, y) => mix([164, 169, 168], [118, 124, 121], fbm(x / 9, y / 34, 301)).map(v => v + grain(x >> 1, y >> 1, 9) * 0.6))],
  back: [120, 120, () => paint(120, 120, (x, y) => mix([139, 143, 141], [96, 101, 96], fbm(x / 17, y / 60, 311)).map(v => v * (y % 60 < 6 ? 0.72 : 1)))],
  stripes: [24, 248, () => paint(24, 248, (x, y) => (Math.floor(y / 31) % 2 ? rgb('#1b1c1a') : rgb('#e9e8de')).map(v => v * (0.86 + 0.14 * noise(x / 6, y / 12, 401))))],
  white: [24, 24, () => paint(24, 24, () => [255, 255, 255])],
};

const PANELS = {
  welcome: [768, 296, () => board(768, 296, GREEN, text('SELAMAT DATANG KE', 384, 92, 50) + text('GENTING HIGHLANDS', 384, 176, 68) + `<rect x="150" y="207" width="468" height="4" fill="${PAPER}"/>` + text('Welcome to Genting Highlands', 384, 255, 34, { fill: '#ffe28a' }))],
  chevron: [192, 240, () => chevron],
  ...Object.fromEntries(['30', '40', '60'].map(v => [`limit${v}`, [192, 192, () => limit(v)]])),
  ...Object.fromEntries(Object.entries(PICTOGRAMS).map(([name, art]) => [name, [208, 208, () => diamond(art)]])),
  ...Object.fromEntries(['bend', 'hairpin', 'winding'].map(name => [`${name}Left`, [208, 208, () => diamond(mirror(PICTOGRAMS[`${name}Right`]))]])),
  sharpBend: [320, 128, () => warning(320, 128, ['SELEKOH', 'TAJAM'], 50)],
  slipperyRoad: [320, 128, () => warning(320, 128, ['JALAN', 'LICIN'], 50)],
  fogArea: [320, 128, () => warning(320, 128, ['KAWASAN', 'BERKABUS'], 48)],
  lowGear: [320, 128, () => warning(320, 128, ['GUNA GEAR', 'RENDAH'], 48)],
  noEntry: [192, 192, () => svg(192, 192, `<rect width="192" height="192" fill="${RED}"/><rect x="34" y="78" width="124" height="36" fill="${PAPER}"/>`)],
  noEntryText: [320, 128, () => svg(320, 128, `<rect width="320" height="128" fill="${RED}"/><rect x="7" y="7" width="306" height="114" rx="9" fill="none" stroke="${PAPER}" stroke-width="5"/>${text('DILARANG', 160, 57, 48)}${text('MASUK', 160, 107, 48)}`)],
  oneWay: [512, 208, () => board(512, 208, BLUE, arrow('ahead', 84, 104, 1.7) + text('JALAN', 320, 92, 68) + text('SEHALA', 320, 162, 68))],
  slowDown: [512, 208, () => warning(512, 208, ['KURANGKAN', 'LAJU'], 72)],
  fogBoard: [512, 208, () => warning(512, 208, ['KAWASAN', 'BERKABUS'], 74)],
  parking: [256, 320, () => service(blue('M96 48 H134 A35 35 0 0 1 134 118 H118 V154 H96 Z M118 68 V98 H132 A15 15 0 0 0 132 68 Z'), ['TEMPAT', 'LETAK KERETA'], 'First World')],
  cableCar: [256, 320, () => service(blue('M70 62 L186 42 V50 L132 60 V80 H168 Q178 80 178 92 V138 Q178 150 168 150 H88 Q78 150 78 138 V92 Q78 80 88 80 H124 V61 L70 70 Z M90 92 V116 H122 V92 Z M134 92 V116 H166 V92 Z'), ['KERETA', 'KABEL'], 'Awana')],
  fuel: [256, 320, () => service(blue('M84 152 V54 Q84 46 92 46 H138 Q146 46 146 54 V96 Q164 96 164 112 V130 Q164 136 169 136 Q174 136 174 130 V84 L158 68 L164 62 L184 82 V130 Q184 146 169 146 Q154 146 154 130 V112 Q154 106 146 106 V152 Z M96 58 V86 H134 V58 Z'), ['STESEN', 'MINYAK'], 'Gohtong Jaya')],
};

const town = (first, second, size) => [512, 156, () => board(512, 156, GREEN, text(first, 256, 58, 30, { fill: '#ffe28a' }) + text(second, 256, 118, size))];
/** Faces that only the climb shows. */
const CLIMB_PANELS = {
  limit50: [192, 192, () => limit('50')],
  rockFall: [320, 128, () => warning(320, 128, ['AWAS', 'BATU JATUH'], 46)],
  steepRoad: [320, 128, () => warning(320, 128, ['CERUN', 'CURAM'], 50)],
  townSempah: town('SELAMAT DATANG KE', 'GENTING SEMPAH', 52),
  townGohtong: town('SELAMAT DATANG KE', 'GOHTONG JAYA', 56),
};

const plate = (w, h, color, body) => svg(w, h, `<rect width="${w}" height="${h}" fill="${color}"/>${body}`);
const zigzag = (w, h, step, dark, light) => plate(w, h, light, Array.from({ length: Math.ceil(h / step) + 2 }, (_, i) => `<path d="M0 ${i * step * 2 - step} L${w / 2} ${i * step * 2 - step * 2.2} L${w} ${i * step * 2 - step} V${i * step * 2} L${w / 2} ${i * step * 2 - step * 1.2} L0 ${i * step * 2} Z" fill="${dark}"/>`).join(''));
const saloon = (x, y, scale, color) => `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-42 10 V-5 L-26 -9 L-12 -24 H16 L30 -9 L42 -5 V10 Z" fill="${color}"/><circle cx="-23" cy="11" r="9" fill="${color}"/><circle cx="23" cy="11" r="9" fill="${color}"/></g>`;
const rates = [['1', 'Kereta / Van', '5.00'], ['2', 'Lori sederhana', '15.00'], ['3', 'Lori berat', '25.00'], ['4', 'Teksi', '3.30'], ['5', 'Bas', '5.00']];
/** The board over a lane that takes cards, laid out like the real one. The brands on it are jokes with pictures of their own: none of them exists. */
const LANE_CARDS = `<rect x="17" y="4" width="446" height="138" fill="#e4e6ee"/><rect x="21" y="8" width="438" height="130" fill="#1a1c26"/>
<rect x="24" y="11" width="432" height="124" fill="#eceef6"/><rect x="24" y="11" width="432" height="43" fill="#27308a"/>${text('LORONG KAD', 240, 42, 29, { fill: '#eceef6', spacing: 2 })}
<rect x="35" y="73" width="74" height="43" rx="5" fill="#1b2036"/><g transform="translate(72 91) skewX(-10)" stroke="#f5d922" stroke-width="0.8">${text("Touch 'n", -2, 0, 17, { fill: '#f5d922' })}${text('GONE', 8, 18, 18, { fill: '#f5d922' })}</g>
<path d="M130 79 L119 94 L130 109" stroke="#27a3dd" stroke-width="7" fill="none"/><path d="M137 79 L144 88 L138 95 L146 101 L137 109" stroke="#1f2a5c" stroke-width="6" fill="none"/>
${text('My', 152, 104, 28, { fill: '#27a3dd', anchor: 'start' })}${text('DEBT', 188, 104, 28, { fill: '#2b3152', anchor: 'start' })}
<g transform="translate(320 106) skewX(-14)" stroke="#252c6b" stroke-width="1.6">${text('POKAI', 0, 0, 33, { fill: '#252c6b' })}</g><path d="M271 81 H285 L280 91 Q278 85 271 81 Z" fill="#f2a01e"/>
<circle cx="399" cy="95" r="20" fill="#e2202c"/><circle cx="426" cy="95" r="20" fill="#f59a23"/><path d="M412.5 80.2 A20 20 0 0 1 412.5 109.8 A20 20 0 0 1 412.5 80.2 Z" fill="#f0641f"/>${text('KOSONG', 412.5, 100, 14, { fill: '#ffffff' })}`;
// The toll plaza, after photos of the real one. Its boards name no real payment brands.
const TOLL_PANELS = {
  tollName: [1720, 106, () => plate(1720, 106, '#dfe2e8', text('GENTING HIGHLANDS ENTRY', 860, 84, 84, { fill: '#3a35b4', spacing: 9 }))],
  tollSpecial: [416, 72, () => plate(416, 72, GREEN, text('LORONG KHAS', 208, 54, 52, { spacing: 3 }))],
  tollLed: [800, 68, () => plate(800, 68, '#08080a', text('GENTING HIGHLANDS', 300, 48, 44, { fill: '#ff2a1c', spacing: 3 }) + text('RM5.00', 700, 46, 38, { fill: '#33e05a' }))],
  tollArrow: [72, 72, () => plate(72, 72, '#050807', '<path d="M30 12 H42 V36 H56 L36 62 L16 36 H30 Z" fill="#1dff8c"/>')],
  tollBanner: [480, 146, () => plate(480, 146, '#14151b', LANE_CARDS)],
  tollIsland: [128, 256, () => plate(128, 256, PAPER, `<rect width="128" height="62" fill="${RED}"/>${text('AWAS', 64, 32, 30)}${text('JANGAN MENGEKOR', 64, 54, 12)}<path d="M34 78 H50 L62 90 V106 L50 118 H34 L22 106 V90 Z" fill="${RED}"/>${saloon(92, 102, 0.5, INK)}${text('Satu kenderaan', 64, 146, 15, { fill: INK })}${text('setiap kali', 64, 164, 15, { fill: INK })}<rect y="182" width="128" height="74" fill="${YELLOW}"/>${text('20 km/j', 64, 214, 30, { fill: INK })}${saloon(38, 238, 0.45, INK)}${saloon(90, 238, 0.45, INK)}`)],
  limit20: [128, 128, () => plate(128, 128, '#7a7f84', `<circle cx="64" cy="64" r="62" fill="${RED}"/><circle cx="64" cy="64" r="46" fill="${PAPER}"/>${text('20', 64, 78, 50, { fill: INK })}${text('km/j', 64, 96, 17, { fill: INK })}`)],
  height21: [128, 128, () => plate(128, 128, '#7a7f84', `<circle cx="64" cy="64" r="62" fill="${RED}"/><circle cx="64" cy="64" r="46" fill="${PAPER}"/>${text('2.1m', 64, 76, 34, { fill: INK })}<path d="M54 32 H74 L64 44 Z M54 98 H74 L64 86 Z" fill="${INK}"/>`)],
  tollNose: [144, 120, () => zigzag(144, 120, 17, INK, '#f08a12')],
  tollKerb: [120, 24, () => plate(120, 24, '#f0a012', `<path d="M0 0 H30 V24 H0 Z M60 0 H90 V24 H60 Z" fill="${INK}"/>`)],
  // The strip below the picture of the Papan Suhu: four metal panels with raised letters.
  suhuName: [800, 252, () => plate(800, 252, '#8f9694', `${[200, 400, 600].map(x => `<rect x="${x - 2}" width="3" height="252" fill="#4d5352"/>`).join('')}${
    [['Selamat Datang ke', 84, 58], ['Genting Highlands', 180, 82]].map(([line, y, size]) => [['#4a504e', 4], ['#f6f6f1', 0]].map(([fill, off]) =>
      `<text x="${400 + off}" y="${y + off}" font-size="${size}" fill="${fill}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="bold">${line}</text>`).join('')).join('')}`)],
  leaves: LEAVES, rubble: RUBBLE,
  // The entrance at Genting Sempah. The badge before the name is made up: a peak in a ring.
  entranceName: [1536, 200, async () => sharp(await paint(1536, 200, (x, y) => {
    const spark = hash(x >> 1, y >> 1, 801), c = mix([30, 31, 33], [48, 49, 50], fbm(x / 60, y / 40, 802)), joint = x % 256 < 2 ? 0.55 : 1;
    return c.map(v => (v + (spark > 0.93 ? 46 * hash(x, y, 803) : 0)) * joint * (1 - 0.18 * step(120, 200, y)) + grain(x, y, 804) * 0.5);
  })).composite([{ input: svg(1536, 200, `<defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#f3dfa6"/><stop offset="0.55" stop-color="#d9b768"/><stop offset="1" stop-color="#b08d45"/></linearGradient></defs>
    ${[['#0b0b0c', 4], ['url(#g)', 0]].map(([fill, off]) => `<g transform="translate(${off} ${off})"><g fill="none" stroke="${fill}" stroke-width="9"><circle cx="170" cy="100" r="58"/><path d="M124 128 L156 74 L176 106 L190 86 L216 128" stroke-linejoin="round"/></g><text x="268" y="138" font-size="108" fill="${fill}" font-family="Arial, Helvetica, sans-serif" font-weight="bold">GENTING HIGHLANDS</text></g>`).join('')}`) }]).png().toBuffer()],
  granite: [248, 120, () => paint(248, 120, (x, y) => mix([150, 134, 112], [112, 101, 88], fbm(x / 34, y / 30, 811)).map(v => (v + (hash(x >> 1, y >> 1, 812) - 0.5) * 46) * (1 - 0.35 * step(0.55, 0.85, fbm(x / 12, y / 90, 813))) + grain(x, y, 814)))],
  turf: [120, 120, SURFACES.turf[2]],
  kerbBlocks: [248, 56, () => paint(248, 56, (x, y) => {
    const worn = step(0.62, 0.74, fbm(x / 13, y / 11, 821) + 0.12 * step(38, 56, y)), c = x < 124 ? [36, 36, 35] : [214, 212, 202];
    return mix(mix(c, [128, 124, 113], worn), ALGAE, 0.55 * step(0.5, 0.9, fbm(x / 30, y / 16, 822) + 0.25 * step(30, 56, y))).map(v => v * (x % 124 < 2 ? 0.5 : 1) + grain(x, y, 823));
  })],
  roofTiles: [368, 184, () => paint(496, 248, (x, y) => {
    // Curved tiles in courses, each casting a shadow on the one below.
    const course = Math.floor(y / 20.7), column = Math.floor(x / 15.5), u = (x % 15.5) / 15.5, t = (y % 20.7) / 20.7, tone = 0.8 + 0.32 * hash(column, course, 831);
    const round = 0.55 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.25)) - 0.25 * step(0.82, 1, u), lip = 0.55 + 0.45 * step(0, 0.3, t) + 0.12 * step(0.85, 1, t);
    return mix([112, 114, 118], [70, 78, 66], 0.8 * step(0.52, 0.85, fbm(x / 40, y / 34, 832))).map(v => v * tone * round * lip + grain(x, y, 833));
  })],
  ridgeTile: [56, 120, () => paint(56, 120, (x, y) => mix([104, 106, 110], [66, 72, 62], fbm(x / 14, y / 20, 841)).map(v => v * (0.55 + 0.45 * step(0, 9, y % 30)) + grain(x, y, 842)))],
  timber: [120, 56, () => paint(120, 56, (x, y) => mix([44, 36, 30], [25, 21, 19], noise(x / 40, y / 2.5, 851)).map(v => v + grain(x, y, 852) * 0.6))],
  plaster: [24, 120, () => paint(56, 248, (x, y) => mix(mix([216, 213, 202], [180, 175, 160], step(0.4, 0.8, fbm(x / 20, y / 60, 861))), ALGAE, 0.5 * step(200, 248, y + 20 * noise(x / 6, 0, 862))).map(v => v + grain(x, y, 863) * 0.7))],
  kioskBand: [368, 88, async () => sharp(await paint(496, 120, (x, y) => mix([218, 215, 204], [178, 172, 158], step(0.45, 0.85, fbm(x / 26, y / 60, 871))).map(v => v * (1 - 0.25 * step(18, 0, y)) + grain(x, y, 872) * 0.7)))
    .composite([{ input: svg(496, 120, `<g stroke="#2a221d" fill="none"><path d="M0 6 H496 M0 113 H496" stroke-width="13"/><path d="M165 0 V120 M331 0 V120" stroke-width="13"/><path d="M8 0 V120 M488 0 V120" stroke-width="14"/><path d="M16 110 Q26 30 158 14 M338 14 Q470 30 480 110 M172 14 Q240 34 248 110 Q256 34 324 14" stroke-width="10"/></g>`) }]).png().toBuffer()],
  kioskGable: [120, 96, async () => sharp(await paint(120, 96, (x, y) => [206, 202, 190].map(v => v * (0.86 + 0.2 * noise(x / 14, y / 20, 881)) + grain(x, y, 882) * 0.7)))
    .composite([{ input: svg(120, 96, '<g stroke="#2a221d" fill="none"><path d="M0 91 H120" stroke-width="11"/><path d="M60 0 V96 M20 92 Q34 44 60 40 Q86 44 100 92" stroke-width="7"/></g>') }]).png().toBuffer()],
  kioskWindow: [368, 130, async () => sharp(await paint(496, 176, (x, y) => {
    // Dark glass with the sky in its upper panes and a drawn curtain inside.
    const curtain = x % 248 > 150 ? 1 : 0, fold = 0.6 + 0.4 * Math.sin(x / 5);
    return mix(mix([36, 44, 47], [112, 126, 132], 0.75 * step(110, 0, y + 0.18 * x % 90)), [74 * fold, 62 * fold, 104 * fold], curtain * 0.6).map(v => v + grain(x, y, 891) * 0.5);
  })).composite([{ input: svg(496, 176, `<g stroke="#d9d6ca" fill="none"><rect x="5" y="5" width="486" height="166" stroke-width="11"/><path d="M165 0 V176 M331 0 V176" stroke-width="10"/><path d="M0 62 H496 M0 118 H496 M82 0 V176 M248 0 V176 M414 0 V176" stroke-width="4"/></g>`) }]).png().toBuffer()],
  kioskDoor: [56, 120, async () => sharp(await paint(120, 248, (x, y) => mix([92, 76, 60], [64, 52, 42], noise(x / 3, y / 60, 901)).map(v => v + grain(x, y, 902) * 0.6)))
    .composite([{ input: svg(120, 248, '<rect x="4" y="4" width="112" height="240" fill="none" stroke="#cfcbbd" stroke-width="8"/><rect x="24" y="26" width="72" height="88" fill="#2a3538" stroke="#352a22" stroke-width="5"/><rect x="24" y="134" width="72" height="90" fill="none" stroke="#352a22" stroke-width="4"/><circle cx="100" cy="128" r="5" fill="#c9c4b0"/>') }]).png().toBuffer()],
  policePost: [416, 100, () => plate(416, 100, BLUE, `<rect x="5" y="5" width="406" height="90" fill="none" stroke="${PAPER}" stroke-width="4"/>${text('PONDOK POLIS', 208, 50, 42, { spacing: 2 })}${text('GENTING SEMPAH', 208, 84, 26, { spacing: 2 })}`)],
  postBands: [56, 120, () => paint(56, 248, (x, y) => mix(Math.floor(y / 49.6) % 2 ? [208, 204, 194] : [176, 32, 28], [120, 98, 82], 0.75 * step(0.6, 0.78, fbm(x / 10, y / 12, 911))).map(v => v + grain(x, y, 912)))],
  chain: [24, 120, () => paint(24, 120, (x, y) => (y % 12 < 6 ? [128, 98, 70] : [58, 44, 34]).map(v => v * (0.7 + 0.5 * noise(x / 4, y / 4, 921))))],
  tollClad: [96, 96, () => plate(96, 96, '#f2f4f6', '<rect width="96" height="3" fill="#9aa0a6"/>')],
  tollSlab: [248, 248, () => paint(248, 248, (x, y) => {
    let c = mix([176, 173, 162], [142, 140, 130], 0.7 * step(0.38, 0.8, fbm(x / 52, y / 40, 501)));
    if (y % 6 < 1) c = c.map(v => v * 0.95);
    return (y < 2 || x < 2 ? c.map(v => v * 0.72) : c).map(v => v + grain(x, y, 502) * 0.8);
  })],
  tollRates: [320, 400, () => board(320, 400, BLUE, `<rect x="12" y="12" width="296" height="62" rx="6" fill="${PAPER}"/>${text('GENTING HIGHLANDS', 160, 40, 27, { fill: BLUE })}${text('ENTRY', 160, 66, 25, { fill: BLUE })}${text('Stesen Caj Jalan Persendirian', 160, 100, 19)}${
    rates.map(([group, name, fee], i) => `<rect x="16" y="${116 + i * 42}" width="288" height="2" fill="${PAPER}"/>${text(group, 36, 146 + i * 42, 27)}${text(name, 62, 146 + i * 42, 20, { anchor: 'start' })}${text(`RM${fee}`, 300, 146 + i * 42, 26, { anchor: 'end', fill: '#ffe28a' })}`).join('')}<rect x="12" y="334" width="296" height="54" rx="6" fill="${GREEN}"/>${text('BAYARAN TANPA TUNAI', 160, 369, 25)}`)],
};

/**
 * createAtlas(guides, posts, faces) -> { texture, mimeType, uv }: uv[name] = { u0, v0, u1, v1, width, height }.
 * guides: { name: rows }. faces: names out of CLIMB_PANELS to add. The picture grows in steps of 512 pixels when 2048 rows are not enough.
 */
export async function createAtlas(guides, posts, faces = []) {
  const tiles = { ...SURFACES, ...PANELS };
  for (const name of faces) if (CLIMB_PANELS[name]) tiles[name] = CLIMB_PANELS[name];
  for (const [name, rows] of Object.entries(guides)) tiles[name] = [...guideSize(rows).map(v => Math.round(v * 0.8)), () => drawGuide(rows)];
  for (const post of posts) tiles[`km${post.km}`] = [128, 256, () => Buffer.from(kilometrePostSvg(post))];
  return pack(tiles);
}

/** The same for the toll plaza, whose picture the rest of the road does without. */
/** Old road paint, 2.5 m of a line half a metre wide: thin in places, with chips and cracks where the asphalt shows. */
const WORN = [248, 56, () => paint(248, 56, (x, y) => { const thin = step(0.5, 0.8, fbm(x / 26, y / 18, 611)), chip = step(0.66, 0.7, fbm(x / 7, y / 6, 621)), crack = step(0.045, 0.015, Math.abs(noise(x / 21, y / 24, 631) - 0.5)); return mix(mix([252, 252, 250], [176, 176, 172], thin), [58, 60, 62], Math.max(chip, crack * 0.75)).map(v => v + grain(x, y, 641) * 0.8); })];
export function createTollAtlas() {
  const { white, concrete, metal, back } = SURFACES;
  return pack({ white, concrete, metal, back, worn: WORN, ...TOLL_PANELS }, 512, true);
}

/** With `nested`, small tiles also fill the room below shorter ones. */
async function pack(tiles, least = ATLAS_SIZE, nested = false) {
  const uv = {}, layers = [], shelves = [];
  let used = 0;
  for (const [name, [width, height, draw]] of Object.entries(tiles).sort(([a, p], [b, q]) => q[1] - p[1] || q[0] - p[0] || (a < b ? -1 : 1))) {
    const w = width + GUTTER * 2, h = height + GUTTER * 2;
    let shelf = shelves.find(s => s.x + w <= s.end && h <= s.high);
    if (!shelf) { shelves.push(shelf = { x: 0, y: used, end: ATLAS_SIZE, high: h }); used += h; }
    if (used > ATLAS_MAX_HEIGHT) throw new Error(`The roadside texture is full at ${name}`);
    const { x, y } = shelf;
    shelf.x += w;
    if (nested && h < shelf.high) shelves.push({ x, y: y + h, end: x + w, high: shelf.high - h });
    // The gutter repeats the border so smaller mip levels do not mix neighbouring tiles.
    const input = await sharp(await sharp(await draw()).resize(width, height, { fit: 'fill' }).removeAlpha().png().toBuffer())
      .extend({ top: GUTTER, bottom: GUTTER, left: GUTTER, right: GUTTER, extendWith: 'copy' }).png().toBuffer();
    layers.push({ input, left: x, top: y });
    uv[name] = { u0: (x + GUTTER + 1) / ATLAS_SIZE, v0: y + GUTTER + 1, u1: (x + w - GUTTER - 1) / ATLAS_SIZE, v1: y + h - GUTTER - 1, width, height };
  }
  const total = Math.max(least, Math.ceil(used / 512) * 512);
  for (const tile of Object.values(uv)) { tile.v0 /= total; tile.v1 /= total; }
  const texture = await sharp({ create: { width: ATLAS_SIZE, height: total, channels: 3, background: '#8a8d84' } })
    .composite(layers).webp({ quality: 86, effort: 6 }).toBuffer();
  return { texture, mimeType: 'image/webp', uv, height: total, usedHeight: used };
}
