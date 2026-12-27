// Resort buildings of the Genting loop: rebuilt facades on the mapped footprints, First World's rainbow
// slabs, Genting Grand's crown and the Chin Swee pagoda, all with one texture atlas.
import sharp from 'sharp';
import { ShapeUtils, Vector2 } from 'three';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { openTunnels } from '../climb/tunnels.mjs';

export const linear = hex => [1, 3, 5].map(i => {
  const s = parseInt(hex.slice(i, i + 2), 16) / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
});
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
export function randomFrom(text) {
  let state = 2166136261;
  for (const c of text) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  return () => {
    state = state + 0x6d2b79f5 | 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- atlas

const ATLAS = 2048, PAD = 16;
/** Outer rectangles in the atlas. The usable tile is PAD smaller on every side. */
const LAYOUT = {
  balcony: [0, 0, 512, 512], balconyTop: [512, 0, 512, 512], punched: [1024, 0, 512, 512], punchedTop: [1536, 0, 512, 512],
  ribbon: [0, 512, 512, 512], ribbonTop: [512, 512, 512, 512], rainbow: [1024, 512, 512, 512], carpark: [1536, 512, 512, 512],
  staff: [0, 1024, 512, 512], mall: [512, 1024, 512, 512], gable: [1024, 1024, 512, 512], blank: [1536, 1024, 512, 256],
  gopuram: [1536, 1280, 256, 128], restoran: [1792, 1280, 256, 64], kedai: [1792, 1344, 256, 64], hotel: [1792, 1408, 256, 64], dewan: [1792, 1472, 256, 64], minyak: [1536, 1408, 256, 64], polis: [1536, 1472, 256, 64],
  shopUpper: [0, 1536, 512, 256], shopGround: [512, 1536, 512, 256], lobby: [1024, 1536, 512, 256], roof: [1536, 1536, 256, 256], clay: [1792, 1536, 256, 256],
  mallGround: [0, 1792, 512, 256], firstWorld: [512, 1792, 768, 128], grand: [1280, 1792, 512, 128], pagoda: [1792, 1792, 256, 256],
  band: [512, 1920, 256, 128], white: [768, 1920, 128, 128], tank: [896, 1920, 128, 128], zinc: [1024, 1920, 256, 128], glaze: [1280, 1920, 256, 128], plant: [1536, 1920, 256, 128],
};
export const TILES = Object.fromEntries(Object.entries(LAYOUT).map(([name, [x, y, w, h]]) =>
  [name, [(x + PAD) / ATLAS, (y + PAD) / ATLAS, (x + w - PAD) / ATLAS, (y + h - PAD) / ATLAS]]));

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const CURTAINS = ['#d9d2c0', '#c9bfa8', '#b9b6ab', '#e4dfd2', '#a99f8c'];
function grid(columns, rows, w, h, draw) {
  let out = '';
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) out += `<g transform="translate(${c * w} ${r * h})">${draw(c, r)}</g>`;
  return out;
}
/** Glass with sky at the top, a dark room below and, now and then, a curtain. */
function glass(x, y, w, h, random, panes = 2) {
  let out = rect(x, y, w, h, '#34434a') + rect(x, y, w, h * 0.42, '#55707a') + rect(x, y + h * 0.42, w, h * 0.12, '#435a63');
  if (random() < 0.55) {
    const cover = 0.25 + random() * 0.7, color = CURTAINS[Math.floor(random() * CURTAINS.length)];
    out += random() < 0.5 ? rect(x, y, w * cover * 0.6, h, color) : rect(x + w - w * cover * 0.6, y, w * cover * 0.6, h, color);
  }
  out += rect(x, y, w, h * 0.1, '#1f282b', 'opacity=".6"');
  for (let i = 1; i < panes; i++) out += rect(x + w * i / panes - 1, y, 2.5, h, '#dcdcd4');
  return out;
}
const airConditioner = (x, y) => rect(x, y, 25, 18, '#c9c9c1') + rect(x, y + 18, 25, 3, '#5f635c')
  + `<circle cx="${x + 9.5}" cy="${y + 9}" r="7" fill="#686d69"/>` + rect(x + 19, y + 3, 4, 12, '#90948e');

const balcony = random => rect(0, 0, 480, 480, '#f4f1e9') + grid(4, 4, 120, 120, () =>
  rect(9, 10, 102, 82, '#8d8f88') + rect(9, 10, 102, 20, '#5d615e') + glass(20, 20, 66, 72, random, 3)
  + rect(9, 10, 6, 82, '#6e716c') + (random() < 0.4 ? airConditioner(87, 60) : '')
  + rect(0, 88, 120, 32, '#faf8f1') + rect(0, 88, 120, 3, '#ffffff') + rect(0, 116, 120, 5, '#b9b6aa'));
const punched = random => rect(0, 0, 480, 480, '#efeae0') + grid(4, 4, 120, 120, () =>
  rect(22, 20, 76, 7, '#fbf9f2') + rect(22, 27, 76, 6, '#8c897f') + rect(26, 28, 68, 56, '#c5c1b6') + glass(29, 32, 62, 50, random, 2)
  + rect(22, 84, 76, 6, '#fffdf6') + rect(22, 90, 76, 3, '#aaa69a') + (random() < 0.3 ? airConditioner(64, 94) : '')
  + rect(0, 0, 120, 2, '#d3cec2'));
const ribbon = random => rect(0, 0, 480, 480, '#ece9e0') + grid(1, 4, 480, 120, () =>
  rect(0, 24, 480, 7, '#85857d') + grid(8, 1, 60, 1, () => glass(0, 30, 60, 50, random, 2) + rect(0, 30, 3.5, 50, '#e6e4dc'))
  + rect(0, 80, 480, 5, '#fffef8') + rect(0, 85, 480, 3, '#aeab9f') + grid(4, 1, 120, 1, () => rect(0, 88, 2, 32, '#cbc7bb') + rect(0, 0, 2, 24, '#cbc7bb')));
const rainbow = random => rect(0, 0, 480, 480, '#fbfaf6') + grid(6, 5, 80, 96, () =>
  rect(15, 20, 50, 56, '#fffffb') + rect(18, 23, 44, 7, '#33403f') + glass(18, 26, 44, 47, random, 2)
  + rect(13, 75, 54, 4, '#fffffb') + rect(13, 79, 54, 3, '#a5a59f') + rect(0, 0, 80, 3, '#c4c4bd'));
const carpark = random => rect(0, 0, 480, 480, '#1d2322') + grid(1, 4, 480, 120, () =>
  rect(0, 0, 480, 11, '#5f635c') + rect(0, 11, 480, 60, '#252c2b') + rect(0, 40, 480, 26, '#333a37')
  + grid(4, 1, 120, 1, c => rect(20 + random() * 30, 14, 44, 3, '#d9e2cf') + (random() < 0.75
    ? `<path d="M${18 + c * 3} 72v-15l12-3 9-11h30l12 11 15 4v14z" fill="${['#4b5152', '#4a2b28', '#626562', '#333c46'][Math.floor(random() * 4)]}"/>` : ''))
  + rect(0, 68, 480, 52, '#bdbcb0') + rect(0, 68, 480, 4, '#d8d7ca') + rect(0, 115, 480, 5, '#80837a')
  + grid(4, 1, 120, 1, () => rect(0, 72, 2, 44, '#94958a')))
  + grid(2, 1, 240, 1, () => rect(0, 0, 13, 480, '#aeaea2') + rect(13, 0, 5, 480, '#4a4f4a'));
const staff = random => rect(0, 0, 480, 480, '#e6e0d0') + grid(4, 4, 120, 120, (c, r) => {
  const louvre = (c + r) % 3 === 0;
  return rect(20, 20, 60, 5, '#f4efe2') + rect(22, 25, 56, 52, '#8f8c80')
    + (louvre ? rect(25, 28, 50, 46, '#4d5c5c') + Array.from({ length: 8 }, (_, i) => rect(25, 30 + i * 5.6, 50, 2.2, '#b3bfbc')).join('') : glass(25, 28, 50, 46, random, 3))
    + rect(19, 77, 62, 5, '#f7f3e7') + (random() < 0.62 ? airConditioner(86, 70) : '')
    + (random() < 0.3 ? rect(24, 86, 52, 2, '#777') + rect(28, 88, 11, 17, '#4a6f94') + rect(42, 88, 13, 13, '#d8d8d2') + rect(58, 88, 12, 19, '#a7493d') : '')
    + rect(0, 0, 120, 5, '#c9c2b0');
}) + rect(113, 0, 5, 480, '#a9a493') + rect(353, 0, 5, 480, '#a9a493');
const mall = random => rect(0, 0, 480, 480, '#e9e3d5') + grid(4, 4, 120, 120, () =>
  rect(0, 0, 118, 118, ['#ece6d8', '#e4decf', '#e9e3d3'][Math.floor(random() * 3)]) + rect(118, 0, 2, 120, '#b9b3a4') + rect(0, 118, 120, 2, '#b9b3a4'))
  + grid(2, 2, 240, 240, () => rect(28, 62, 184, 116, '#8c8a80') + grid(4, 1, 44, 1, () => `<g transform="translate(32 0)">${glass(0, 67, 44, 106, random, 1)}${rect(0, 67, 3, 106, '#d4d2c8')}</g>`)
    + rect(22, 54, 196, 9, '#faf6ea') + rect(28, 63, 184, 7, '#555851') + rect(22, 178, 196, 6, '#faf6ea') + rect(22, 184, 196, 3, '#a19d90') + rect(32, 118, 176, 4, '#d4d2c8'));
const gable = random => rect(0, 0, 480, 480, '#f1ede3') + grid(2, 4, 240, 120, () => rect(0, 0, 240, 2, '#d0cbbf') + rect(0, 0, 2, 120, '#dcd7cb'))
  + grid(1, 4, 480, 120, () => rect(204, 22, 72, 6, '#fffdf5') + rect(208, 28, 64, 60, '#a5a297') + glass(212, 32, 56, 54, random, 2) + rect(204, 88, 72, 5, '#fffdf5'));
// Drawn at half height: 15 m of plain concrete needs little detail.
const blank = () => '<g transform="scale(1 .46667)">' + rect(0, 0, 480, 480, '#d2d0c5') + grid(4, 4, 120, 120, () => rect(0, 0, 120, 2, '#b0afa3') + rect(0, 0, 2, 120, '#bcbbb0')
  + [20, 100].flatMap(x => [25, 95].map(y => `<circle cx="${x}" cy="${y}" r="2.5" fill="#a9a89d"/>`)).join('')) + '</g>';

const SHOPS = ['#a83228', '#1f5c8a', '#d9a32a', '#2f7a4a', '#e8e2d2', '#7a3d73'];
const shopUpper = random => rect(0, 0, 480, 224, '#ece2cc') + grid(3, 1, 160, 224, () =>
  rect(0, 0, 8, 224, '#d3c8b0') + rect(0, 0, 160, 10, '#fbf4e2') + rect(0, 10, 160, 5, '#9f9684')
  + rect(20, 42, 128, 10, '#f8f1df') + rect(22, 52, 124, 96, '#7f7c71') + glass(26, 57, 56, 87, random, 2) + glass(86, 57, 56, 87, random, 2)
  + rect(18, 148, 132, 8, '#f8f1df') + rect(18, 156, 132, 4, '#9f9684') + (random() < 0.7 ? airConditioner(30, 176) : '') + (random() < 0.5 ? airConditioner(100, 178) : ''));
const shopGround = random => rect(0, 0, 480, 224, '#8b867a') + grid(3, 1, 160, 224, c => {
  const color = SHOPS[c * 2 % SHOPS.length], open = c !== 1;
  return rect(8, 4, 146, 48, color) + rect(16, 14, 30, 28, '#f3ecd9') + rect(56, 18, 82, 8, '#f3ecd9') + rect(56, 32, 56, 6, '#f3ecd9') + rect(8, 52, 146, 8, '#2a2a27')
    + (open ? rect(12, 60, 138, 164, '#2b2e2b') + rect(16, 74, 130, 62, '#5c4c36') + rect(16, 96, 130, 5, '#c7b48a') + rect(16, 122, 130, 5, '#c7b48a')
      + Array.from({ length: 9 }, (_, i) => rect(19 + i * 14, 80 + random() * 6, 9, 14, SHOPS[Math.floor(random() * 6)])).join('')
      + Array.from({ length: 6 }, (_, i) => rect(18 + i * 21, 160 + random() * 10, 18, 40, ['#8a6a45', '#5e7a50', '#b9b2a0'][i % 3])).join('') + rect(60, 64, 40, 4, '#f7f2d2')
      : rect(12, 60, 138, 160, '#a4a8a4') + Array.from({ length: 20 }, (_, i) => rect(12, 62 + i * 8, 138, 2, '#7c817d')).join(''))
    + rect(0, 0, 9, 224, '#cfc6b2') + rect(9, 52, 3, 172, '#6b675c');
});
const lobby = () => rect(0, 0, 480, 224, '#6f6a5f') + rect(0, 0, 480, 30, '#d8d2c3') + rect(0, 30, 480, 8, '#3c3d39')
  + grid(4, 1, 120, 1, () => rect(12, 38, 96, 170, '#26302f') + rect(12, 38, 96, 60, '#465a5c') + rect(16, 62, 88, 4, '#d8c795') + rect(16, 140, 88, 50, '#453f35')
    + rect(58, 38, 4, 170, '#a9a698') + rect(0, 30, 13, 194, '#b7b0a0') + rect(107, 30, 13, 194, '#8c867a')) + rect(0, 206, 480, 18, '#57544b');
const mallGround = random => rect(0, 0, 480, 224, '#8a8375') + rect(0, 0, 480, 44, '#ded6c4') + rect(0, 44, 480, 8, '#4a4a43')
  + grid(3, 1, 160, 1, () => rect(12, 52, 136, 156, '#27302f') + grid(3, 1, 45, 1, () => `<g transform="translate(13 0)">${rect(0, 54, 43, 62, '#4f666a') + rect(0, 120, 43, 84, '#3c4542') + rect(8, 128 + random() * 16, 26, 40, SHOPS[Math.floor(random() * 6)], 'opacity=".55"')}</g>`)
    + rect(0, 44, 13, 180, '#c4bba7')) + rect(0, 206, 480, 18, '#5c584d');
const roof = () => rect(0, 0, 224, 224, '#8f9189') + [0, 45, 90, 135, 180].map(x => rect(x, 0, 2, 224, '#74776f')).join('')
  + '<path d="M20 30q50-20 80 10t70 50q-20 40-70 22T30 90z" fill="#7b7f76"/><path d="M130 140q40-10 60 20t-40 40-60-20z" fill="#6f7469"/>';
const clay = () => rect(0, 0, 224, 224, '#c9c4bc') + grid(14, 1, 16, 224, () => rect(0, 0, 4, 224, '#9b958c') + rect(8, 0, 5, 224, '#e8e3db'))
  + Array.from({ length: 14 }, (_, r) => rect(0, r * 16, 224, 3, '#8a847b')).join('');
const glaze = () => rect(0, 0, 224, 96, '#cbc6bd') + grid(14, 1, 16, 96, () => rect(0, 0, 5, 96, '#8b857c') + rect(8, 0, 5, 96, '#fffbf2') + '<circle cx="10.5" cy="88" r="7" fill="#f4efe4"/>')
  + [0, 24, 48, 72].map(y => rect(0, y, 224, 3, '#9a948b')).join('');
const zinc = () => rect(0, 0, 224, 96, '#c4c8c4') + grid(28, 1, 8, 96, () => rect(0, 0, 3, 96, '#a0a5a1')) + rect(0, 47, 224, 2, '#8b908b');
const band = () => rect(0, 0, 224, 96, '#f3f0e7') + rect(0, 0, 224, 8, '#ffffff') + rect(0, 88, 224, 8, '#b5b2a6') + [0, 56, 112, 168].map(x => rect(x, 8, 2, 80, '#c9c5b9')).join('');
const tank = () => rect(0, 0, 96, 96, '#c6cdca') + grid(4, 4, 24, 24, () => rect(0, 0, 24, 2, '#8d9693') + rect(0, 0, 2, 24, '#8d9693') + rect(7, 7, 10, 10, '#d9dfdc'));
const plant = () => rect(0, 0, 224, 96, '#a3a8a3') + grid(4, 1, 56, 96, () => rect(3, 6, 50, 84, '#bfc3bd') + '<circle cx="28" cy="38" r="21" fill="#3f4543"/><circle cx="28" cy="38" r="5" fill="#9aa09b"/>'
  + [66, 72, 78, 84].map(y => rect(8, y, 40, 3, '#6d736f')).join(''));
const pagodaWall = () => rect(0, 0, 224, 224, '#f3e6c6') + rect(0, 0, 224, 26, '#9d2a1c') + rect(0, 26, 224, 6, '#d9a53a') + rect(0, 206, 224, 18, '#a93222')
  + '<path d="M62 206v-92q0-52 50-52t50 52v92z" fill="#8e2317"/><path d="M72 206v-90q0-42 40-42t40 42v90z" fill="#2b2320"/>'
  + [84, 98, 112, 126, 140].map(x => rect(x - 1.5, 80, 3, 126, '#a9381f')).join('') + [110, 138, 166].map(y => rect(72, y, 80, 3, '#a9381f')).join('')
  + rect(18, 84, 26, 70, '#2f7550') + rect(22, 88, 18, 62, '#e6cf96') + rect(180, 84, 26, 70, '#2f7550') + rect(184, 88, 18, 62, '#e6cf96');

/** One storey of a temple gate tower: painted niches between short columns. */
const gopuram = random => rect(0, 0, 224, 96, '#e9c46a') + rect(0, 0, 224, 9, '#f7ecd0') + rect(0, 9, 224, 5, '#b23a48') + rect(0, 82, 224, 14, '#2a9d8f') + rect(0, 80, 224, 3, '#f7ecd0')
  + grid(7, 1, 32, 1, c => {
    const color = ['#d1495b', '#3d7ea6', '#4c956c', '#e07a3f', '#8e5ea2'][(c + Math.floor(random() * 3)) % 5];
    return rect(0, 14, 5, 66, '#f7ecd0') + rect(7, 20, 23, 60, '#6b3b32') + `<path d="M7 34q11.5-20 23 0" fill="${color}"/><path d="M10 80v-24q0-9 8.5-9t8.5 9v24z" fill="${color}"/><circle cx="18.5" cy="41" r="5.5" fill="#f0d9b5"/>`;
  });

const GLYPHS = {
  F: [8, 'M0 14V0H8M0 6.5H7'], I: [2, 'M1 0V14'], R: [9, 'M0 14V0H5Q9 0 9 3.7T5 7.4H0M5 7.4L9 14'],
  S: [9, 'M9 2.4Q8 0 4.7 0 .4 0 .4 3.6 .4 6.4 4.6 7 9 7.7 9 10.6 9 14 4.6 14 1 14 0 11.4'], T: [9, 'M0 0H9M4.5 0V14'], W: [13, 'M0 0L3.2 14 6.5 3 9.8 14 13 0'],
  O: [10, 'M5 0Q10 0 10 7T5 14 0 7 5 0Z'], L: [7.5, 'M0 0V14H7.5'], D: [9.5, 'M0 0V14H4Q9.5 14 9.5 7T4 0Z'], H: [9, 'M0 0V14M9 0V14M0 7H9'], E: [8, 'M8 0H0V14H8M0 6.8H7'],
  G: [9.5, 'M9.5 3Q8.5 0 5 0 0 0 0 7T5 14 9.5 9.5V7.6H5.5'], N: [9, 'M0 14V0L9 14V0'], A: [10, 'M0 14L5 0 10 14M1.8 9.5H8.2'],
  K: [9, 'M0 0V14M9 0L0 8.5M3.5 5.5L9 14'], P: [9, 'M0 14V0H5Q9 0 9 4T5 8H0'], M: [11, 'M0 14V0L5.5 9 11 0V14'], Y: [10, 'M0 0L5 7 10 0M5 7V14'], B: [9, 'M0 0V14H5Q9 14 9 10.3T5 6.7H0M5 6.7Q8.3 6.7 8.3 3.3T5 0H0'],
};
function lettering(text, width, height, ground, ink, margin = 16) {
  let x = 0, paths = '';
  for (const c of text) {
    if (c === ' ') { x += 6; continue; }
    paths += `<path transform="translate(${x} 0)" d="${GLYPHS[c][1]}"/>`;
    x += GLYPHS[c][0] + 4.5;
  }
  const scale = Math.min((width - margin * 2 - 4) / (x - 4.5), (height - margin * 2) / 14);
  return rect(0, 0, width, height, ground)
    + `<g transform="translate(${(width - (x - 4.5) * scale) / 2} ${(height - 14 * scale) / 2}) scale(${scale})" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">${paths}</g>`;
}

/** Tile drawings. ledges: heights that shed rain, as [y, strength, reach]; mottle: large uneven patches. */
const ART = {
  balcony: { draw: balcony, ledges: [119, 239, 359, 479].map(y => [y, 0.25, 60]) }, punched: { draw: punched, ledges: [92, 212, 332, 452].map(y => [y, 0.4, 42]) },
  ribbon: { draw: ribbon, ledges: [88, 208, 328, 448].map(y => [y, 0.4, 40]) }, rainbow: { draw: rainbow, ledges: [82, 178, 274, 370, 466].map(y => [y, 0.22, 26]) },
  carpark: { draw: carpark, ledges: [72, 192, 312, 432].map(y => [y, 0.6, 50]) }, staff: { draw: staff, ledges: [5, 82, 125, 202, 245, 322, 365, 442].map(y => [y, 0.55, 45]) },
  mall: { draw: mall, ledges: [187, 427].map(y => [y, 0.45, 60]) }, gable: { draw: gable, ledges: [[2, 0.6, 120], [93, 0.4, 70], [213, 0.45, 80], [333, 0.4, 70], [453, 0.4, 26]] }, blank: { draw: blank, ledges: [1, 113].map(y => [y, 0.55, 79]) },
  shopUpper: { draw: shopUpper, ledges: [[14, 0.6, 50], [158, 0.4, 45]], clampY: true }, shopGround: { draw: shopGround, ledges: [], clampY: true },
  lobby: { draw: lobby, ledges: [[0, 0.4, 24]], clampY: true }, mallGround: { draw: mallGround, ledges: [[0, 0.5, 40]], clampY: true },
  roof: { draw: roof, ledges: [], mottle: 0.35 }, clay: { draw: clay, ledges: [], mottle: 0.4 }, glaze: { draw: glaze, ledges: [], clampY: true, mottle: 0.2 }, zinc: { draw: zinc, ledges: [[0, 0.4, 90]] },
  band: { draw: band, ledges: [[8, 0.65, 60]], clampY: true }, white: { draw: () => rect(0, 0, 96, 96, '#ffffff'), ledges: [], mottle: 0 }, tank: { draw: tank, ledges: [[0, 0.3, 70]] },
  plant: { draw: plant, ledges: [], clampY: true }, pagoda: { draw: pagodaWall, ledges: [[32, 0.2, 60]], clampY: true },
  firstWorld: { draw: () => lettering('FIRST WORLD HOTEL', 736, 96, '#f7f4ea', '#b3201d'), ledges: [], clampY: true, mottle: 0.05 },
  grand: { draw: () => lettering('GENTING GRAND', 480, 96, '#f7f1df', '#a51c1a'), ledges: [], clampY: true, mottle: 0.05 },
};
ART.gopuram = { draw: gopuram, ledges: [], clampY: true, mottle: 0.15 };
for (const [name, text, ground, ink] of [['restoran', 'RESTORAN', '#a83228', '#fbf3dc'], ['kedai', 'KEDAI', '#1f5c8a', '#fbf3dc'], ['hotel', 'HOTEL', '#f7f1df', '#275a4c'],
  ['dewan', 'DEWAN', '#5a2a1c', '#e8c260'], ['minyak', 'STESEN MINYAK', '#f4f2ea', '#2b5d50'], ['polis', 'BALAI POLIS', '#1f3f77', '#ffffff']]) {
  ART[name] = { draw: () => lettering(text, 224, 32, ground, ink, 7), ledges: [], clampY: true, mottle: 0.05 };
}
for (const name of ['balcony', 'punched', 'ribbon']) ART[`${name}Top`] = { ...ART[name], clampY: true, ledges: [...ART[name].ledges, [0, 1, 330]] };

const smooth = t => t * t * (3 - 2 * t);
/** Noise that repeats after `cells` grid steps. */
function tileNoise(random, cells) {
  const values = Array.from({ length: cells * cells }, random);
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
    const at = (i, j) => values[((y0 + j) % cells + cells) % cells * cells + ((x0 + i) % cells + cells) % cells];
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
  };
}

async function drawTile(name, w, h) {
  const { draw, ledges, mottle = 0.12 } = ART[name];
  // The stained top row must line up with the plain tile below it, so both use the same random numbers.
  const random = randomFrom(name.replace('Top', ''));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${draw(random)}</svg>`;
  const pixels = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
  const large = tileNoise(random, 4), fine = tileNoise(random, 32), rows = ledges.map(() => [tileNoise(random, 48), tileNoise(random, 12)]);
  const grime = [70, 76, 62];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let dirt = mottle * (large(x / w * 4, y / h * 4) * 0.7 + fine(x / w * 32, y / h * 32) * 0.3);
    ledges.forEach(([top, strength, reach], i) => {
      const below = ((y - top) % h + h) % h;
      if (below >= reach) return;
      const [thin, broad] = rows[i], length = 0.25 + 0.75 * broad(x / w * 12, 0);
      const streak = clamp(thin(x / w * 48, 0) * 1.5 - 0.35, 0, 1) * 0.75 + 0.25;
      dirt = Math.max(dirt, strength * 0.76 * streak * clamp(1 - below / (reach * length), 0, 1));
    });
    for (let c = 0; c < 3; c++) pixels[(y * w + x) * 3 + c] = Math.round(pixels[(y * w + x) * 3 + c] * (1 - dirt) + grime[c] * dirt * (0.35 + 0.65 * pixels[(y * w + x) * 3 + c] / 255));
  }
  return pixels;
}

export async function buildAtlas() {
  const atlas = Buffer.alloc(ATLAS * ATLAS * 3, 210);
  for (const [name, [left, top, width, height]] of Object.entries(LAYOUT)) {
    const w = width - PAD * 2, h = height - PAD * 2, pixels = await drawTile(name, w, h);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const sx = (x - PAD + w) % w, sy = ART[name].clampY ? clamp(y - PAD, 0, h - 1) : (y - PAD + h) % h;
      pixels.copy(atlas, ((top + y) * ATLAS + left + x) * 3, (sy * w + sx) * 3, (sy * w + sx) * 3 + 3);
    }
  }
  return sharp(atlas, { raw: { width: ATLAS, height: ATLAS, channels: 3 } }).webp({ quality: 84, effort: 5 }).toBuffer();
}

// ---------------------------------------------------------------- geometry

export class Geometry {
  positions = []; normals = []; uvs = []; colors = []; indices = [];
  /** Corners run counter-clockwise from the bottom left, seen from outside. color: rgb, or a function of a corner. */
  quad(corners, [u0, v0, u1, v1], color) {
    const [a, b, c, d] = corners, first = this.positions.length / 3;
    const p = c.map((v, i) => v - a[i]), q = d.map((v, i) => v - b[i]);
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], length = Math.hypot(...n);
    if (length < 1e-6) return;
    const uvs = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
    corners.forEach((corner, i) => {
      this.positions.push(...corner);
      this.normals.push(...n.map(v => v / length));
      this.uvs.push(...uvs[i]);
      this.colors.push(...(typeof color === 'function' ? color(corner) : color).map(v => clamp(v, 0, 1)));
    });
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  data(name) {
    // Steps of 8 mm, a quarter of a texel and three 8-bit levels are invisible and make the cells far smaller.
    const rounded = (values, steps) => Float32Array.from(values, v => Math.round(v * steps) / steps);
    return { name, positions: rounded(this.positions, 128), normals: rounded(this.normals, 128), uvs: rounded(this.uvs, 8192), colors: rounded(this.colors, 85), indices: Uint32Array.from(this.indices) };
  }
}

/** Part of a tile: columns and rows counted from its top left, out of the tile's own division. */
function part(tile, columns, rows, column, row, wide, high, flip = false) {
  const [u0, v0, u1, v1] = TILES[tile], du = (u1 - u0) / columns, dv = (v1 - v0) / rows;
  const left = u0 + column * du, right = left + wide * du;
  return [flip ? right : left, v0 + row * dv, flip ? left : right, v0 + (row + high) * dv];
}
export const whole = tile => TILES[tile];
export const at = (p, y) => [p[0], y, p[1]];
export const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const push = (p, n, d) => [p[0] + n[0] * d, p[1] + n[1] * d];

export function inside([x, z], loop) {
  let hit = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, zi] = loop[i], [xj, zj] = loop[j];
    if (zi > z !== zj > z && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
export function edgesOf(loop) {
  return loop.map((a, i) => {
    const b = loop[(i + 1) % loop.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    return { a, b, length, d, n: [-d[1], d[0]] };
  });
}

/** Reads the footprint of a prism: the outline of its upward faces, wound so that edgesOf gives outward normals. */
function readPrism(gltf, readPrimitive, node) {
  const points = [], ids = new Map(), triangles = [], counts = new Map();
  let base = Infinity, top = -Infinity;
  const idOf = (x, z) => {
    const key = `${x.toFixed(2)},${z.toFixed(2)}`;
    if (!ids.has(key)) ids.set(key, points.push([x, z]) - 1);
    return ids.get(key);
  };
  for (const primitive of gltf.meshes[node.mesh].primitives) {
    const { positions: p, indices } = readPrimitive(node, primitive);
    for (let i = 1; i < p.length; i += 3) { base = Math.min(base, p[i]); top = Math.max(top, p[i]); }
    for (let t = 0; t < indices.length; t += 3) {
      const [i, j, k] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
      const e = [0, 1, 2].map(c => p[j + c] - p[i + c]), f = [0, 1, 2].map(c => p[k + c] - p[i + c]);
      const up = e[2] * f[0] - e[0] * f[2], size = Math.hypot(e[1] * f[2] - e[2] * f[1], up, e[0] * f[1] - e[1] * f[0]);
      if (!(up > size * 0.5)) continue;
      const corners = [i, j, k].map(v => idOf(p[v], p[v + 2]));
      triangles.push([i, j, k].map(v => [p[v], p[v + 2], p[v + 1]]));
      corners.forEach((a, c) => { const b = corners[(c + 1) % 3]; counts.set(`${a}>${b}`, [a, b]); });
    }
  }
  const next = new Map([...counts.values()].filter(([a, b]) => !counts.has(`${b}>${a}`)));
  const loops = [];
  while (next.size) {
    const loop = [];
    for (let id = next.keys().next().value; next.has(id);) { loop.push(points[id]); const to = next.get(id); next.delete(id); id = to; }
    loops.push(loop);
  }
  const outline = loops.sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)))[0];
  let loop = node.name.startsWith('Landmark') ? outline : outline.filter((b, i) => {
    const a = outline.at(i - 1), c = outline[(i + 1) % outline.length];
    return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 0.02;
  });
  if (areaOf(loop) > 0) loop = loop.reverse();
  return { name: node.name, loop, base, top, height: top - base, area: Math.abs(areaOf(loop)), eaves: Math.min(...triangles.flat().map(v => v[2])), roof: triangles };
}

const areaOf = loop => loop.reduce((sum, a, i) => sum + (a[0] * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * a[1]) / 2, 0);
/** A flat-roofed prism over any outline. `kind` picks the style, `plain` leaves out relief that is too far away to see. */
export function makePrism({ name, outline, base, top, kind, plain = false }) {
  const loop = areaOf(outline) > 0 ? [...outline].reverse() : outline;
  const faces = ShapeUtils.triangulateShape(loop.map(p => new Vector2(...p)), []);
  const roof = faces.map(face => face.map(i => [...loop[i], top])).map(t => areaOf(t) > 0 ? [t[0], t[2], t[1]] : t);
  return { name, loop, base, top, height: top - base, area: Math.abs(areaOf(loop)), eaves: top, roof, kind, plain };
}

/** Ground height from the course terrain. */
function groundReader(gltf, readPrimitive) {
  const node = gltf.nodes.find(n => n.name === 'Terrain'), size = 24, buckets = new Map();
  for (const primitive of gltf.meshes[node.mesh].primitives) {
    const { positions: p, indices } = readPrimitive(node, primitive);
    for (let t = 0; t < indices.length; t += 3) {
      const [i, j, k] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
      const area = (p[j + 2] - p[i + 2]) * (p[k] - p[i]) - (p[j] - p[i]) * (p[k + 2] - p[i + 2]);
      if (area <= 1e-6) continue;
      const triangle = [p[i], p[i + 1], p[i + 2], p[j], p[j + 1], p[j + 2], p[k], p[k + 1], p[k + 2], area];
      for (let x = Math.floor(Math.min(p[i], p[j], p[k]) / size); x <= Math.max(p[i], p[j], p[k]) / size; x++) {
        for (let z = Math.floor(Math.min(p[i + 2], p[j + 2], p[k + 2]) / size); z <= Math.max(p[i + 2], p[j + 2], p[k + 2]) / size; z++) {
          const key = `${x},${z}`;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(triangle);
        }
      }
    }
  }
  return ([x, z]) => {
    let height = -Infinity;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz, area] of buckets.get(`${Math.floor(x / size)},${Math.floor(z / size)}`) ?? []) {
      const b = ((z - az) * (cx - ax) - (x - ax) * (cz - az)) / area, c = ((bz - az) * (x - ax) - (bx - ax) * (z - az)) / area;
      if (b >= -1e-4 && c >= -1e-4 && b + c <= 1.0002) height = Math.max(height, ay + b * (by - ay) + c * (cy - ay));
    }
    return height;
  };
}

// ---------------------------------------------------------------- building styles

const STYLES = {
  balcony: { tile: 'balcony', top: 'balconyTop', bay: 3.8, floor: 3.2, ground: 'lobby', groundHeight: 5, gable: true, relief: 'balcony', cornice: 0.7 },
  punched: { tile: 'punched', top: 'punchedTop', bay: 3.4, floor: 3.2, ground: 'lobby', groundHeight: 5, gable: true, relief: 'pilaster', cornice: 0.5 },
  ribbon: { tile: 'ribbon', top: 'ribbonTop', bay: 4, floor: 3.6, ground: 'lobby', groundHeight: 5, relief: 'shade', cornice: 0.3 },
  carpark: { tile: 'carpark', top: 'carpark', bay: 4.2, floor: 3.2, ground: null, relief: 'deck', cornice: 0 },
  staff: { tile: 'staff', top: 'staff', bay: 3.4, floor: 3.1, ground: null, relief: null, cornice: 0.45 },
  mall: { tile: 'mall', top: 'mall', bay: 4, floor: 4, ground: 'mallGround', groundHeight: 5.5, relief: 'pilaster', cornice: 0.6 },
  shop: { tile: 'shopUpper', top: 'shopUpper', bay: 4.6, floor: 3.4, columns: 3, rows: 1, ground: 'shopGround', groundHeight: 3.8, relief: null, cornice: 0.8 },
};
const TINTS = {
  balcony: ['#ffffff', '#fff3da', '#f6e6da', '#eef3ea'], punched: ['#ffeec4', '#fff8ea', '#f8dcbe', '#f3e0d6'], ribbon: ['#fffdf4', '#f4ecd8', '#eef0ee'], carpark: ['#f0f0e6', '#e0ddd0'],
  staff: ['#fff3d6', '#f3dcc0', '#e4ecdf', '#ffffff'], mall: ['#fff0d8', '#f6dcbc', '#ffffff', '#f4e6d4'], shop: ['#ffffff', '#fbe3bd', '#d8e8df', '#f7d8cb'],
};
const ACCENTS = ['#b5533a', '#d09a3c', '#4c8096', '#7f9a58', '#9c4b45', '#e9dcc0'];

// Colours of the blocks around the car park, read by eye from a photo of the resort.
const LOOKS = {
  // White hotel with red pillars, green slabs and a green roof.
  building_136: { kind: 'balcony', tint: '#fbfaf4', accent: '#b23a34', slab: '#2f7f5c', trim: '#25805a', roof: '#4f8a68' },
  // The low block in front of it: red pillars, ochre slabs, a dark mossy roof.
  building_246: { kind: 'balcony', tint: '#fbf8ee', accent: '#b04a3c', slab: '#c09a58', trim: '#b89252', roof: '#4d6654' },
  // Cream hotel with grey-blue slabs and roof edge.
  building_114: { kind: 'balcony', tint: '#ffedb8', accent: '#f2dca4', slab: '#8fb0cc', trim: '#7f9fc4', roof: '#d3d6d2' },
  building_148: { kind: 'carpark', tint: '#f6f6ee', roof: '#8b8e8e' },
  'building_28bb2579-b629-4a9c-b481-9c46b980cc40_part_1': { kind: 'mall', tint: '#f7f5ee', accent: '#e9e3d2', roof: '#eef0ee' },
  // The bridge to the other hotels.
  building_51: { kind: 'mall', tint: '#4f9ed8', accent: '#d8343a', roof: '#2f86d8' },
};
const PLAZA = 'building_8b12b6d7-fbc4-4187-ac09-a52a1a3c5592_part_', PLAZA_ROOFS = ['#d02c30', '#2f86d8', '#f1dca6', '#12a06a', '#e8862e', '#2a5fc4', '#1fb0c8'];
/** The hall below First World has a roof in strips of every colour. */
const lookOf = name => LOOKS[name] ?? (name.startsWith(PLAZA) ? { roof: PLAZA_ROOFS[+name.slice(PLAZA.length) % PLAZA_ROOFS.length] } : {});

function styleOf({ name, height, area, loop, kind }, random) {
  if (kind) return kind;
  if (/^building_(8b12|588314|28bb|290|197|193|14$|70$)/.test(name) || /_part_6$/.test(name) && height < 32) return 'mall';
  const longest = Math.max(...edgesOf(loop).map(e => e.length));
  if (height >= 60) return random() < 0.55 ? 'balcony' : 'punched';
  if (height >= 38) return area > 9000 ? 'ribbon' : random() < 0.5 ? 'punched' : 'balcony';
  if (height >= 24) return area > 1200 ? ['ribbon', 'carpark', 'punched'][Math.floor(random() * 3)] : 'staff';
  if (height >= 14) return area > 1000 ? random() < 0.35 ? 'carpark' : 'mall' : 'staff';
  return longest > 17 ? 'shop' : 'house';
}

const MOSS = linear('#6f7a58');
/** Weathering by height above ground and below the roof, over a tint. */
export function weather(tint, ground, top, seed) {
  return ([x, y, z]) => {
    const low = Math.exp(-Math.max(0, y - ground) / 3.5) * 0.45, patch = 0.94 + 0.06 * Math.sin(x * 0.11 + z * 0.07 + seed) * Math.sin(y * 0.09 + seed * 2);
    return mix(tint, MOSS, low * 0.7).map(v => v * patch * (1 - low * 0.35) * (1 - 0.1 * Math.exp(-Math.max(0, top - y) / 4)));
  };
}

export function box(out, center, along2, [length, depth, height], y, tile, color, topTile = 'white', topColor = color) {
  const d = along2, n = [-d[1], d[0]];
  const corner = (s, t) => [center[0] + d[0] * s * length / 2 + n[0] * t * depth / 2, center[1] + d[1] * s * length / 2 + n[1] * t * depth / 2];
  const ring = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
  ring.forEach((a, i) => { const b = ring[(i + 1) % 4]; out.quad([at(a, y), at(b, y), at(b, y + height), at(a, y + height)], whole(tile), color); });
  out.quad(ring.map(p => at(p, y + height)), whole(topTile), topColor);
}
/** A slab that sticks out of a wall between two points. */
function ledge(out, a, b, n, depth, y0, y1, uv, color, ends = false, open = false) {
  const a1 = push(a, n, depth), b1 = push(b, n, depth);
  out.quad([at(a1, y0), at(b1, y0), at(b1, y1), at(a1, y1)], uv, color);
  // A balcony is open behind its rail.
  if (!open) out.quad([at(a1, y1), at(b1, y1), at(b, y1), at(a, y1)], whole('white'), corner => color(corner).map(v => v * 0.8));
  out.quad([at(a, y0), at(b, y0), at(b1, y0), at(a1, y0)], whole('white'), corner => color(corner).map(v => v * 0.42));
  if (ends) {
    out.quad([at(a, y0), at(a1, y0), at(a1, y1), at(a, y1)], whole('white'), corner => color(corner).map(v => v * 0.85));
    out.quad([at(b1, y0), at(b, y0), at(b, y1), at(b1, y1)], whole('white'), corner => color(corner).map(v => v * 0.85));
  }
}
function offsetLoop(loop, distance) {
  const edges = edgesOf(loop);
  return loop.map((p, i) => {
    const m = edges.at(i - 1).n, n = edges[i].n, k = 1 + m[0] * n[0] + m[1] * n[1];
    const s = distance / Math.max(0.5, k);
    return [p[0] + (m[0] + n[0]) * s, p[1] + (m[1] + n[1]) * s];
  });
}
/** Upstand round a flat roof, with a projecting cornice below it. */
export function parapet(out, loop, top, height, cornice, color, trim = color) {
  const outer = offsetLoop(loop, 0.12), inner = offsetLoop(loop, -0.25), lip = cornice ? offsetLoop(loop, 0.12 + cornice) : null, shade = k => c => color(c).map(v => v * k);
  loop.forEach((_, i) => {
    const j = (i + 1) % loop.length, length = Math.hypot(outer[j][0] - outer[i][0], outer[j][1] - outer[i][1]);
    const pieces = Math.max(1, Math.round(length / 22));
    for (let k = 0; k < pieces; k++) out.quad([at(along(outer[i], outer[j], k / pieces), top - 0.05), at(along(outer[i], outer[j], (k + 1) / pieces), top - 0.05), at(along(outer[i], outer[j], (k + 1) / pieces), top + height), at(along(outer[i], outer[j], k / pieces), top + height)], whole('band'), trim);
    out.quad([at(outer[i], top + height), at(outer[j], top + height), at(inner[j], top + height), at(inner[i], top + height)], whole('white'), shade(0.75));
    out.quad([at(inner[j], top), at(inner[i], top), at(inner[i], top + height), at(inner[j], top + height)], whole('band'), shade(0.7));
    if (!lip) return;
    out.quad([at(lip[i], top - 0.45), at(lip[j], top - 0.45), at(lip[j], top), at(lip[i], top)], whole('white'), shade(0.95));
    out.quad([at(lip[i], top), at(lip[j], top), at(outer[j], top), at(outer[i], top)], whole('white'), shade(0.7));
    out.quad([at(loop[i], top - 0.45), at(loop[j], top - 0.45), at(lip[j], top - 0.45), at(lip[i], top - 0.45)], whole('white'), shade(0.4));
  });
}
/** The mapped roof: flat at height y, or with its own slopes when y is null. */
export function mappedRoof(out, prism, y, color) {
  const xs = prism.loop.map(p => p[0]), zs = prism.loop.map(p => p[1]), left = Math.min(...xs), low = Math.min(...zs);
  const size = Math.max(Math.max(...xs) - left, Math.max(...zs) - low, 24), [u0, v0, u1, v1] = whole('roof');
  for (const triangle of prism.roof) {
    const first = out.positions.length / 3, [a, b, c] = triangle, slope = y === null;
    const e = [b[0] - a[0], slope ? b[2] - a[2] : 0, b[1] - a[1]], f = [c[0] - a[0], slope ? c[2] - a[2] : 0, c[1] - a[1]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], length = Math.hypot(...n), normal = n.map(v => v / length);
    for (const [x, z, height] of triangle) {
      out.positions.push(x, y ?? height, z); out.normals.push(...normal); out.colors.push(...color);
      out.uvs.push(u0 + (x - left) / size * (u1 - u0), v0 + (z - low) / size * (v1 - v0));
    }
    out.indices.push(first, first + 1, first + 2);
  }
}
/** Hipped roof over four corners. The ridge ends at `ridge`, the eaves hang over the walls. */
export function hippedRoof(out, loop, eaves, ridge, overhang, tile, color) {
  let corners = offsetLoop(loop, overhang);
  const side = i => Math.hypot(corners[i][0] - corners[(i + 1) % 4][0], corners[i][1] - corners[(i + 1) % 4][1]);
  if (side(0) + side(2) < side(1) + side(3)) corners = [...corners.slice(1), corners[0]];
  const [a, b, c, d] = corners, inset = Math.min(0.5, (side(1) + side(3)) / (side(0) + side(2)) * 0.42);
  const left = along(a, d, 0.5), right = along(b, c, 0.5), e = at(along(left, right, inset), ridge), f = at(along(left, right, 1 - inset), ridge), low = p => at(p, eaves - 0.15);
  out.quad([low(a), low(b), f, e], whole(tile), color); out.quad([low(c), low(d), e, f], whole(tile), color);
  out.quad([low(b), low(c), f, f], whole(tile), color); out.quad([low(d), low(a), e, e], whole(tile), color);
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % 4];
    out.quad([at(p, eaves - 0.4), at(q, eaves - 0.4), low(q), low(p)], whole('white'), linear('#d8d2c2'));
  });
  out.quad([d, c, b, a].map(p => at(p, eaves - 0.4)), whole('white'), linear('#8a877c'));
}

/** The visible walls of a building: tiled storeys, a ground floor, a stained foundation and shallow relief. */
export function walls(out, prism, kind, { ground, covered, flush, random, tint, look = {}, top = prism.top }) {
  const style = prism.plain ? { ...STYLES[kind], relief: null, cornice: 0 } : STYLES[kind], { columns = 4, rows = 4 } = style, seed = random() * 9, drawn = ACCENTS[Math.floor(random() * ACCENTS.length)], accent = linear(look.accent ?? drawn);
  const longest = Math.max(...edgesOf(prism.loop).map(e => e.length)), painted = random() < 0.45 || Boolean(look.accent);
  for (const edge of edgesOf(prism.loop)) {
    const { a, b, n, length } = edge, probes = Math.max(2, Math.ceil(length / 5)),
      samples = Array.from({ length: probes + 1 }, (_, i) => ground(push(along(a, b, i / probes), n, 0.4)));
    const low = Math.min(...samples), high = Math.max(...samples);
    const buried = clamp(Math.floor((low - prism.base) / style.floor), 0, Math.max(0, Math.floor((top - prism.base) / style.floor) - 1));
    const start = prism.base + buried * style.floor, color = weather(tint, Math.max(low, prism.base), top, seed), bays = Math.max(1, Math.round(length / style.bay));
    const gable = style.gable && length < 19 && length < longest * 0.6;
    const hidden = (p, q, y0, y1) => {
      if (y1 < Math.min(ground(push(p, n, 0.4)), ground(push(q, n, 0.4)), ground(push(along(p, q, 0.5), n, 0.4))) - 0.5) return true;
      return covered([along(p, q, 0.03), along(p, q, 0.97), along(p, q, 0.5)], n, y0, y1);
    };
    const wall = (p, q, y0, y1, uv, paint = color) => {
      if (hidden(p, q, y0, y1)) return;
      if (flush([along(p, q, 0.03), along(p, q, 0.5), along(p, q, 0.97)], n, y0, y1)) [p, q] = [push(p, n, 0.12), push(q, n, 0.12)];
      out.quad([at(p, y0), at(q, y0), at(q, y1), at(p, y1)], uv, paint);
    };

    if (low - 1.5 < start) {
      const bottom = low - 1.5;
      // A building on a steep slope stands on parking decks, not on a blank cliff of concrete.
      const decks = start - bottom > 8 ? Math.floor((start - bottom - 2) / 3.2) : 0, deckBase = start - decks * 3.2, deckBays = Math.max(1, Math.round(length / 4.2));
      for (let i = 0; decks && i < deckBays; i += 4) for (let f = 0; f < decks; f += 4) {
        const wide = Math.min(4, deckBays - i), high = Math.min(4, decks - f);
        wall(along(a, b, i / deckBays), along(a, b, (i + wide) / deckBays), start - (f + high) * 3.2, start - f * 3.2, part('carpark', 4, 4, 0, 0, wide, high), color);
      }
      const foot = decks ? deckBase : start, pieces = Math.max(1, Math.round(length / 15)), dark = weather(linear('#b9b8aa'), low, start + 30, seed);
      for (let i = 0; i < pieces; i++) wall(along(a, b, i / pieces), along(a, b, (i + 1) / pieces), bottom, foot, part('blank', 1, 15, 0, 0, 1, clamp(foot - bottom, 1, 15)), dark);
    }
    let y = start;
    if (style.ground && top - start > style.groundHeight + style.floor * 0.7) {
      y += style.groundHeight;
      const units = style.ground === 'lobby' ? 4 : 3, count = Math.max(1, Math.round(length / (style.ground === 'lobby' ? 5 : 4.8)));
      for (let i = 0; i < count; i += units) {
        const wide = Math.min(units, count - i);
        wall(along(a, b, i / count), along(a, b, (i + wide) / count), start, y, part(style.ground, units, 1, 0, 0, wide, 1));
      }
      if (kind === 'shop' && !prism.plain && length > 9 && high < start + 3) {
        for (let i = 0; i < count; i++) {
          const p = along(a, b, (i + 0.04) / count), q = along(a, b, (i + 0.96) / count);
          if (hidden(p, q, start, y)) continue;
          const canvas = linear(['#b23a2e', '#e6e0cf', '#2f6f58', '#d49a2f', '#2c5f86'][Math.floor(random() * 5)]), p1 = push(p, n, 1.7), q1 = push(q, n, 1.7);
          out.quad([at(p1, y - 1.3), at(q1, y - 1.3), at(q, y - 0.35), at(p, y - 0.35)], whole('zinc'), canvas);
          out.quad([at(p1, y - 1.65), at(q1, y - 1.65), at(q1, y - 1.3), at(p1, y - 1.3)], whole('white'), canvas.map(v => v * 0.85));
          out.quad([at(q1, y - 1.32), at(p1, y - 1.32), at(p, y - 0.37), at(q, y - 0.37)], whole('white'), canvas.map(v => v * 0.35));
        }
      } else if (kind !== 'shop' && !prism.plain && length > 14 && !hidden(a, b, start, y)) ledge(out, a, b, n, 1.3, y - 0.3, y + 0.35, whole('band'), corner => color(corner).map(v => v * 0.9), true);
    }
    const floors = Math.max(1, Math.round((top - y) / style.floor)), step = (top - y) / floors;
    // Stair and lift cores break up long hotel fronts.
    const cores = style.gable && length > 45 ? 3 + Math.floor(random() * 2) : 0, isCore = i => cores > 0 && i >= 0 && i + columns <= bays && i / columns % cores === 1;
    for (let i = 0; i < bays; i += columns) {
      const wide = Math.min(columns, bays - i), p = along(a, b, i / bays), q = along(a, b, (i + wide) / bays), flip = random() < 0.5, shift = Math.floor(random() * (columns - wide + 1));
      for (let done = 0; done < floors; done += rows) {
        const count = Math.min(rows, floors - done), y1 = top - done * step, y0 = y1 - count * step;
        if (gable) { if (!i) wall(a, b, y0, y1, part('gable', 1, 4, 0, 0, 1, count)); continue; }
        if (isCore(i)) { wall(p, q, y0, y1, part('gable', 1, 4, 0, 0, 1, count), look.accent ? color : corner => mix(color(corner), accent, 0.35)); continue; }
        wall(p, q, y0, y1, part(done ? style.tile : style.top, columns, rows, shift, 0, wide, count, flip));
      }
      if (gable || length < 9 || isCore(i)) continue;
      const sill = look.slab ? weather(linear(look.slab), Math.max(low, prism.base), top, seed) : color, end = !i || i + wide >= bays || isCore(i - columns) || isCore(i + columns);
      if (style.relief === 'balcony' || style.relief === 'deck' || style.relief === 'shade') {
        const [depth, from, to] = { balcony: [1.15, 0, 0.27], deck: [0.45, 0, 0.42], shade: [0.75, 0.73, 0.79] }[style.relief];
        for (let f = 0; f < floors; f++) {
          const y0 = y + (f + from) * step, y1 = y + (f + to) * step;
          if (!hidden(p, q, y0, y1)) ledge(out, p, q, n, depth, y0, y1, part(style.relief === 'shade' ? 'white' : 'band', 1, 1, 0, 0, 1, 1, f % 2 === 1), sill, end, style.relief === 'balcony');
        }
      }
      if (style.relief && style.relief !== 'shade') {
        const wideness = style.relief === 'balcony' ? 0.5 : 0.7, depth = { balcony: 1.35, deck: 0.7, pilaster: 0.45 }[style.relief], step4 = 13;
        for (const [middle, last] of [[p, false], ...(i + wide >= bays ? [[q, true]] : [])]) {
          const s = middle === p && !i ? wideness / 2 : last ? -wideness / 2 : 0, c = [middle[0] + edge.d[0] * s, middle[1] + edge.d[1] * s];
          const l = [c[0] - edge.d[0] * wideness / 2, c[1] - edge.d[1] * wideness / 2], r = [c[0] + edge.d[0] * wideness / 2, c[1] + edge.d[1] * wideness / 2];
          for (let y0 = y; y0 < top - 0.1; y0 += step4) {
            const y1 = Math.min(top, y0 + step4);
            if (hidden(l, r, y0, y1)) continue;
            const l1 = push(l, n, depth), r1 = push(r, n, depth), paint = kind === 'mall' || painted ? corner => mix(color(corner), accent, look.accent ? 0.9 : 0.6) : color;
            out.quad([at(l1, y0), at(r1, y0), at(r1, y1), at(l1, y1)], whole('white'), paint);
            out.quad([at(l, y0), at(l1, y0), at(l1, y1), at(l, y1)], whole('white'), corner => paint(corner).map(v => v * 0.8));
            out.quad([at(r1, y0), at(r, y0), at(r, y1), at(r1, y1)], whole('white'), corner => paint(corner).map(v => v * 0.8));
          }
        }
      }
    }
  }
}

/** Lift cores, water tanks and cooling plant, kept inside the roof edge. */
function rooftop(out, prism, tint, random) {
  const { loop, top } = prism, edges = edgesOf(loop), main = edges.reduce((a, b) => b.length > a.length ? b : a), n = main.n;
  const fits = (p, r) => Array.from({ length: 8 }, (_, i) => [p[0] + Math.cos(i * Math.PI / 4) * r, p[1] + Math.sin(i * Math.PI / 4) * r]).every(q => inside(q, loop));
  const taken = [], xs = loop.map(p => p[0]), zs = loop.map(p => p[1]);
  const place = radius => {
    for (let i = 0; i < 40; i++) {
      const p = [Math.min(...xs) + random() * (Math.max(...xs) - Math.min(...xs)), Math.min(...zs) + random() * (Math.max(...zs) - Math.min(...zs))];
      if (fits(p, radius + 0.8) && taken.every(([q, r]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > r + radius)) { taken.push([p, radius]); return p; }
    }
    return null;
  };
  const scale = clamp(prism.height / 45, 0.7, 1.4), shaded = corner => tint.map(v => v * (corner[1] > top + 0.5 ? 0.95 : 0.72));
  for (let i = 0; i < clamp(Math.round(prism.area / 1500), 1, 4); i++) {
    const size = [9 * scale, 6 * scale, 5 * scale], p = place(Math.hypot(size[0], size[1]) / 2);
    if (!p) continue;
    box(out, p, main.d, size, top, 'blank', shaded, 'roof');
    box(out, p, main.d, [size[0] + 0.9, size[1] + 0.9, 0.35], top + size[2], 'white', tint.map(v => v * 0.8));
    if (random() < 0.6) box(out, p, main.d, [size[0] * 0.55, size[1] * 0.6, 2.4], top + size[2] + 0.35, 'tank', [0.75, 0.8, 0.8]);
  }
  for (let i = 0; i < clamp(Math.round(prism.area / 900), 1, 5); i++) {
    const p = place(4.2);
    if (!p) continue;
    for (const s of [-1, 1]) box(out, push(p, main.d, s * 2.1), main.d, [3.6, 3.2, 2.6], top + 0.5, 'tank', [0.72, 0.78, 0.8]);
    box(out, p, main.d, [8, 3.4, 0.5], top, 'white', [0.2, 0.21, 0.19]);
  }
  for (let i = 0; i < clamp(Math.round(prism.area / 700), 1, 6); i++) {
    const p = place(3.4);
    if (p) box(out, p, n, [5.6, 2, 1.7], top, 'plant', [0.8, 0.82, 0.8], 'plant');
  }
}

export function building(prism, context) {
  const random = randomFrom(prism.name), out = new Geometry(), look = lookOf(prism.name), kind = prism.name === TEMPLE ? 'temple' : look.kind ?? styleOf(prism, random);
  if (prism.name === ARENA) { arena(out, prism, context); return out.data(prism.name); }
  if (kind === 'temple') templeHall(out, prism, context, random);
  else if (prism.top - prism.eaves > 0.5) {
    const tint = linear(TINTS.mall[1]);
    walls(out, prism, 'mall', { ...context, random, tint, top: prism.eaves });
    mappedRoof(out, prism, null, linear('#b9654a'));
    parapet(out, prism.loop, prism.eaves, 0.25, 1, () => tint);
  } else if (kind === 'house') {
    const tint = linear(TINTS.staff[Math.floor(random() * 4)]), four = prism.loop.length === 4, eaves = four ? prism.top - Math.min(2.2, prism.height * 0.25) : prism.top;
    walls(out, prism, 'staff', { ...context, random, tint, top: eaves });
    const color = linear(['#a5563a', '#8f4a36', '#5f7f6b', '#8d9490', '#4f6d86'][Math.floor(random() * 5)]);
    if (four) hippedRoof(out, prism.loop, eaves, prism.top, 0.9, random() < 0.6 ? 'clay' : 'zinc', color);
    else { mappedRoof(out, prism, prism.top, linear('#c9c9bf')); parapet(out, prism.loop, prism.top, 0.3, 0.9, () => tint.map(v => v * 0.8)); }
  } else {
    const drawn = TINTS[kind][Math.floor(random() * TINTS[kind].length)], tint = linear(look.tint ?? drawn), four = prism.loop.length === 4, pitched = kind === 'shop' && four && prism.area < 420;
    const eaves = pitched ? prism.top - Math.min(2, prism.height * 0.2) : prism.top;
    walls(out, prism, kind, { ...context, random, tint, look, top: eaves });
    if (pitched) hippedRoof(out, prism.loop, eaves, prism.top, 1, 'clay', linear(['#a5563a', '#8f4a36', '#7b5a48'][Math.floor(random() * 3)]));
    else {
      const color = weather(tint, prism.base, prism.top + 40, 1);
      mappedRoof(out, prism, prism.top, linear(look.roof ?? '#c4c6ba'));
      parapet(out, prism.loop, prism.top, STYLES[kind].cornice ? 1.2 : 0.9, prism.plain ? 0 : STYLES[kind].cornice, look.trim ? () => linear(look.trim) : color);
      if (prism.name === CARPARK_DECK.name) parkedCars(out, prism, random);
      else if (prism.area > 130 && prism.height > 13 && prism.name !== GRAND_DRUM && !prism.plain) rooftop(out, prism, tint, random);
    }
  }
  return out.data(prism.name);
}

// ---------------------------------------------------------------- landmarks

const TEMPLE = 'building_07b85bd1-88e5-41d1-aa8c-8fad683b258b_part_1';
const GRAND_DRUM = 'building_3be171ad-eda3-477c-8eca-b9b270a80236_part_1';
const GRAND_TWIN = 'building_3be171ad-eda3-477c-8eca-b9b270a80236_footprint_base';
const RED = linear('#c02a1a'), GLAZE = linear('#d9772a'), GOLD = linear('#f0b63a'), CREAM = linear('#fdf0d2');

const LIME = '#8fe36a', FAN_GREEN = '#0b8a5c';
// Bands of the painted fan from the green middle outwards, one list for each half.
const FANS = {
  gold: ['#f8e98e', '#1c9be2', '#e9b91c', '#d9242c'], rose: ['#f0833f', '#2b62c8', '#f59a70', '#a98fd0'],
  sun: ['#f5df62', '#2f7fd2', '#edc63a', '#dc3340'], amber: ['#f2933a', '#3a62bc', '#e8b84a', '#8467b4'],
};
// Per tower: where the lime columns stand, and the fans between them, as parts of the front from left to right.
const FRONTS = [
  { columns: [0, 0.2, 0.83, 1], fans: [[0, 1, 0.5, 'gold', 'rose']] },
  { columns: [0, 0.36, 1], fans: [[0, 0.36, 0.18, 'gold', 'rose'], [0.36, 1, 0.68, 'amber', 'sun']] },
];
/** Colour of First World's painted front. u runs from its left to its right, v from the bottom to the top, both 0-1. */
export function fanColor(front, u, v) {
  const [from, to, middle, left, right] = front.fans.find(f => u <= f[1]) ?? front.fans.at(-1);
  const t = u < middle ? (middle - u) / (middle - from) : (u - middle) / (to - middle), wedge = 0.07 + 0.36 * v ** 1.7;
  if (t < wedge) return FAN_GREEN;
  // Each band starts high at the outer edge and drops steeply towards the wedge.
  const reach = (1 - (1 - Math.min(1, (t - wedge) / (1 - wedge))) ** 2) ** 0.7, band = [0.86, 0.56, 0.26].filter(height => v < height * reach).length;
  return FANS[u < middle ? left : right][band];
}

function firstWorldTower(prism, { ground }, index) {
  const out = new Geometry(), edges = edgesOf(prism.loop), lengths = edges.map(e => e.length), ends = edges.map((e, i) => i).filter(i => lengths[i] > 12), height = prism.height, floors = 30;
  const sides = [edges.slice(ends[0] + 1, ends[1]), [...edges.slice(ends[1] + 1), ...edges.slice(0, ends[0])]], front = FRONTS[index];
  const cream = linear('#fff8e6'), lime = linear(LIME), start = prism.base, podium = 8, base = start + podium, floor = (height - podium) / floors, TILE = 5;
  const shade = (color, i) => corner => color.map(v => v * (0.95 + 0.05 * Math.sin(corner[1] * 0.13 + i)) * (1 - 0.12 * Math.exp(-(prism.top - corner[1]) / 6)));
  /** One column of windows. Floors of the same colour join, up to the height of the tile. */
  const paintColumn = (p, q, colorAt, i) => {
    for (let low = 0; low < floors;) {
      const color = colorAt((low + 0.5) / floors);
      let high = low + 1;
      while (high < floors && high - low < TILE && colorAt((high + 0.5) / floors) === color) high++;
      const y0 = base + low * floor, y1 = base + high * floor;
      out.quad([at(p, y0), at(q, y0), at(q, y1), at(p, y1)], part('rainbow', 6, TILE, i % 6, 0, 1, high - low), shade(linear(color), i));
      low = high;
    }
  };
  /** A lime stair tower on the front with a small pointed roof. */
  const limeColumn = (center, d, n) => {
    const half = 2.6, depth = 1.6, l = push(center, d, -half), r = push(center, d, half), l1 = push(l, n, depth), r1 = push(r, n, depth), top = prism.top + 5;
    // The hut covers the last five metres.
    for (let y = base; y < prism.top - 0.1; y += 13) {
      const y1 = Math.min(prism.top, y + 13);
      out.quad([at(l1, y), at(r1, y), at(r1, y1), at(l1, y1)], whole('white'), lime);
      out.quad([at(l, y), at(l1, y), at(l1, y1), at(l, y1)], whole('white'), lime.map(v => v * 0.75));
      out.quad([at(r1, y), at(r, y), at(r, y1), at(r1, y1)], whole('white'), lime.map(v => v * 0.75));
    }
    for (let f = 1; f < floors; f += 2) { const y = base + f * floor, a = push(push(center, d, -0.6), n, depth + 0.03), b = push(push(center, d, 0.6), n, depth + 0.03); out.quad([at(a, y), at(b, y), at(b, y + 1), at(a, y + 1)], whole('white'), linear('#33403f')); }
    const hut = push(center, n, depth - half);
    box(out, hut, d, [half * 2, half * 2, 5], prism.top, 'white', lime);
    ring(out, hut, 4, Math.atan2(d[1], d[0]) + Math.PI / 4, [[half, top], [half * 1.65, top], [half * 1.65, top + 0.5], [0.1, top + 3.6]], 'white', corner => linear(corner[1] > top + 0.6 ? '#b86a72' : '#e6dcd8'));
  };
  for (const side of sides) {
    const total = side.reduce((sum, e) => sum + e.length, 0);
    let done = 0;
    side.forEach((edge, i) => {
      const { a, b, n, length } = edge, low = Math.min(ground(a), ground(b)), windows = Math.max(1, Math.round(length / 2));
      for (let top = start, row = 0; top > low - 1.5; top -= 12.8, row++) out.quad([at(a, top - 12.8), at(b, top - 12.8), at(b, top), at(a, top)], part('carpark', 4, 4, i % 4, 0, 1, 4), weather(cream, low, prism.top, 1));
      if (low < start) for (let y = start - 3.2; y > low - 3; y -= 3.2) ledge(out, a, b, n, 0.5, y, y + 1.3, part('band', 4, 1, i % 4, 0, 1, 1), weather(cream, low, prism.top, 1));
      out.quad([at(a, start), at(b, start), at(b, base), at(a, base)], part('lobby', 4, 1, i % 4, 0, 1, 1), weather(cream, Math.max(low, start), prism.top, 1));
      for (let k = 0; k < windows; k++) {
        const u = (done + (k + 0.5) / windows * length) / total;
        paintColumn(along(a, b, k / windows), along(a, b, (k + 1) / windows), v => fanColor(front, u, v), i * windows + k);
      }
      ledge(out, a, b, n, 2.2, base - 0.8, base, whole('band'), () => cream.map(v => v * 0.85));
      for (const u of front.columns) {
        const place = clamp(u * total, 2.6, total - 2.6) - done;
        if (place >= 0 && place < length) limeColumn(along(a, b, place / length), edge.d, n);
      }
      done += length;
    });
    // The green field rises over the roof in a low arch.
    for (const [, , middle] of front.fans) {
      let at0 = middle * total;
      const edge = side.find(e => (at0 -= e.length) < 0) ?? side.at(-1), center = push(along(edge.a, edge.b, 1 + at0 / edge.length), edge.n, 0.2), width = Math.min(24, total * 0.2), steps = 8, green = linear(FAN_GREEN);
      const rise = t => prism.top + 1 + 4 * (1 - (t * 2 - 1) ** 2);
      for (let k = 0; k < steps; k++) {
        const s = k / steps, t = (k + 1) / steps, l = push(center, edge.d, (s - 0.5) * width), r = push(center, edge.d, (t - 0.5) * width), l1 = push(l, edge.n, -3), r1 = push(r, edge.n, -3);
        out.quad([at(l, prism.top - 0.5), at(r, prism.top - 0.5), at(r, rise(t)), at(l, rise(s))], whole('white'), green);
        out.quad([at(l, rise(s)), at(r, rise(t)), at(r1, rise(t)), at(l1, rise(s))], whole('white'), green.map(v => v * 1.15));
        out.quad([at(r1, prism.top - 0.5), at(l1, prism.top - 0.5), at(l1, rise(s)), at(r1, rise(t))], whole('white'), green.map(v => v * 0.8));
      }
    }
  }
  for (const i of ends) {
    const { a, b, n, length } = edges[i], low = Math.min(ground(a), ground(b)), windows = Math.round(length / 2.4), [, , , ...halves] = front.fans.at(i === ends[0] ? -1 : 0);
    for (let top = base; top > low - 1.5; top -= 12) for (const s of [0, 0.5]) {
      const p = along(a, b, s), q = along(a, b, s + 0.5);
      out.quad([at(p, top - 12), at(q, top - 12), at(q, top), at(p, top)], whole('blank'), weather(cream, low, prism.top, 1));
    }
    for (let k = 0; k < windows; k++) paintColumn(along(a, b, k / windows), along(a, b, (k + 1) / windows), v => fanColor({ fans: [[0, 1, 0.5, ...halves]] }, (k + 0.5) / windows, v), k);
    ledge(out, a, b, n, 0.5, prism.top - 1.2, prism.top, whole('band'), () => lime, true);
  }
  mappedRoof(out, prism, prism.top, linear('#c4c6ba'));
  parapet(out, prism.loop, prism.top, 1.6, 0.6, () => lime);
  for (const [s, side] of sides.entries()) {
    const middle = side[Math.floor(side.length / 2)], d = middle.d, center = push(middle.a, middle.n, -5), width = 52, tall = width * 96 / 736, y = prism.top + 5.4;
    const l = push(center, d, -width / 2), r = push(center, d, width / 2);
    out.quad([at(l, y), at(r, y), at(r, y + tall), at(l, y + tall)], whole('firstWorld'), [1, 1, 1]);
    if (!s) box(out, push(center, middle.n, -5.8), d, [width + 0.4, 11, tall + 4], prism.top + 1.4, 'blank', cream.map(v => v * 0.85), 'roof');
  }
  return out.data(prism.name);
}

/** The round hall beside the car park: white rings, a dark band of glass and a tent roof. */
const ARENA = 'building_28bb2579-b629-4a9c-b481-9c46b980cc40_part_0';
function arena(out, prism, { ground }) {
  const xs = prism.loop.map(p => p[0]), zs = prism.loop.map(p => p[1]), center = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2], { top } = prism;
  const sides = 40, far = Math.max(...prism.loop.map(p => Math.hypot(p[0] - center[0], p[1] - center[1]))), radius = Math.min(far, (Math.max(...xs) - Math.min(...xs)) / 2);
  const low = Math.min(prism.base, ...prism.loop.map(ground)) - 1.5, white = linear('#f4f2ea'), cream = linear('#ecd9bb'), glassy = linear('#1f3b38'), red = linear('#a8322e');
  const band = (r0, y0, r1, y1, color) => ring(out, center, sides, 0, [[r0, y0], [r1, y1]], 'white', color);
  band(radius - 1.2, low, radius - 1.2, top - 8.4, linear('#b9b8aa')); band(radius - 1.2, top - 8.4, radius - 1.2, top - 6.6, red); band(radius - 1.2, top - 6.6, radius - 1.2, top - 5.2, cream);
  band(radius - 1.2, top - 5.2, radius, top - 5.2, cream.map(v => v * 0.5)); band(radius, top - 5.2, radius, top - 3.8, white); band(radius - 0.3, top - 3.8, radius - 0.3, top - 1.6, glassy); band(radius, top - 1.6, radius, top + 1, white);
  band(radius, top + 1, radius - 0.5, top + 1, white); band(radius - 0.5, top + 1, radius - 0.5, top, white.map(v => v * 0.8));
  mappedRoof(out, prism, top, linear('#a9aca6'));
  for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10; box(out, polar(...center, radius - 1.1, a), [-Math.sin(a), Math.cos(a)], [0.5, 0.6, top - 5.2 - low], low, 'white', cream); }
  band(radius * 0.7, top, radius * 0.7, top + 3, cream);
  // The tent hangs lower between its ribs.
  const ribs = 12, peak = top + 8.5, edge = radius * 0.86, tent = linear('#e9edf0'), under = tent.map(v => v * 0.45);
  for (let i = 0; i < ribs; i++) {
    const a = -i / ribs * Math.PI * 2, b = -(i + 1) / ribs * Math.PI * 2, m = (a + b) / 2, p = at(polar(...center, edge, a), top + 2), q = at(polar(...center, edge, b), top + 2), sag = at(polar(...center, edge * 0.93, m), top + 3), tip = at(center, peak);
    out.quad([p, sag, tip, tip], whole('white'), tent); out.quad([sag, q, tip, tip], whole('white'), tent.map(v => v * 0.9));
    out.quad([sag, p, tip, tip], whole('white'), under); out.quad([q, sag, tip, tip], whole('white'), under);
  }
}

/** The map has eight storeys here, some below the ground; the source stands twice as high over it as in photos. */
export const CARPARK_DECK = { name: 'building_148', top: 485 };
const CAR_COLORS = ['#e8e9e8', '#c9ccce', '#e8e9e8', '#a9adb0', '#2a2d30', '#3b4046', '#a02a28', '#7d8388', '#5c1f22', '#30465c'];
/** Bays, cars and stair huts on the top deck. */
function parkedCars(out, prism, random) {
  const { loop, top } = prism, main = edgesOf(loop).reduce((a, b) => b.length > a.length ? b : a), { a: origin, d } = main, n = [-main.n[0], -main.n[1]], place = (s, t) => push(push(origin, d, s), n, t);
  const free = (p, r) => Array.from({ length: 8 }, (_, i) => polar(...p, r, i * Math.PI / 4)).every(q => inside(q, loop)), huts = [], line = linear('#dcdcd4');
  for (const [s, t] of [[-20, 24], [32, 12], [55, 45], [12, 60], [-35, 50]]) {
    const p = place(s, t);
    if (!free(p, 7)) continue;
    huts.push(p);
    box(out, p, d, [7, 4.5, 3.2], top, 'white', linear('#f1e6c8'));
    const corner = (x, y) => push(push(p, d, x * 3.5), n, y * 2.25), four = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    hippedRoof(out, areaOf(four) > 0 ? four.reverse() : four, top + 3.2, top + 5.2, 0.7, 'clay', linear('#b4543c'));
  }
  for (let row = 0; row < 16; row++) for (const half of [0, 1]) for (let k = -70; k < 70; k++) {
    const p = place(k * 2.6 + 1.3, 4.5 + row * 17 + half * 5);
    if (!free(p, 3.2) || huts.some(h => Math.hypot(h[0] - p[0], h[1] - p[1]) < 7.5)) continue;
    const edge = push(p, d, 1.3), l = push(edge, d, -0.05), r = push(edge, d, 0.05), mark = [push(l, n, -2.3), push(r, n, -2.3), push(r, n, 2.3), push(l, n, 2.3)].map(q => at(q, top + 0.06));
    out.quad(d[0] * n[1] - d[1] * n[0] > 0 ? mark.reverse() : mark, whole('white'), line);
    if (random() > 0.72) continue;
    const color = linear(CAR_COLORS[Math.floor(random() * CAR_COLORS.length)]), nose = random() < 0.5 ? 1 : -1, tall = random() < 0.15 ? 0.35 : 0;
    box(out, p, n, [4.3, 1.75, 0.72], top + 0.22, 'white', corner => color.map(v => v * (corner[1] < top + 0.5 ? 0.55 : 1)), 'white', color);
    box(out, push(p, n, nose * -0.2), n, [2.3 + tall * 2, 1.5, 0.5 + tall], top + 0.94, 'white', linear('#20272b'), 'white', color.map(v => v * 0.95));
  }
}

/** The round landing pad beside the car park, from the map; height, paint and rim by eye from photos and from above. */
export const HELIPAD = { center: [829, -1624], radius: 21 };
/** The ramp down from it: the way it runs, half its width, and where it starts and ends, in metres from the middle of the pad. */
export const HELIPAD_RAMP = { way: [0.2, 0.9798], half: 2.1, from: 17, to: 33.5, apron: 2.2 };
/** The guardhouse beside the foot of the ramp. */
export const HELIPAD_HOUSE = { center: [842.4, -1594.4], long: 5, deep: 3.8 };
function helipad(name, ground) {
  const out = new Geometry(), { center, radius } = HELIPAD, around = Array.from({ length: 24 }, (_, i) => ground(polar(...center, radius, i * Math.PI / 12))), top = Math.max(...around) + 1.6, low = Math.min(...around) - 1.5;
  const DRUM = radius - 5, DECK = radius - 3.6, EDGE = radius + 0.7, STEEL = linear('#3d4140');
  // A white drum carries a deck of concrete, with an open steel rim round it.
  ring(out, center, 48, 0, [[DRUM, low], [DRUM, top - 0.5]], 'blank', weather(linear('#f3f2ec'), low, top, 1));
  ring(out, center, 48, 0, [[DRUM, top - 0.5], [DECK, top - 0.5], [DECK, top]], 'white', linear('#8d8d86'));
  ring(out, center, 48, 0, [[DECK, top], [13.2, top]], 'white', ([x, , z]) => mix(linear('#6a625b'), linear('#4d4742'), 0.5 + 0.5 * Math.sin(x * 0.6) * Math.cos(z * 0.45)));
  ring(out, center, 48, 0, [[13.2, top], [0.05, top]], 'white', ([x, , z]) => mix(linear('#a3a29a'), linear('#86867f'), 0.5 + 0.5 * Math.sin(x * 0.7 + 1) * Math.cos(z * 0.55)));
  for (const [r, wide] of [[13.2, 0.45], [7, 0.3]]) ring(out, center, 48, 0, [[r, top + 0.05], [r - wide, top + 0.05]], 'white', linear('#dcdbd2'));
  const BEAMS = 72;
  for (let i = 0; i < BEAMS; i++) {
    const angle = i / BEAMS * Math.PI * 2, d = [Math.cos(angle), Math.sin(angle)], n = [-d[1], d[0]], p = (r, s, y) => at(push(push(center, d, r), n, s * 0.09), y);
    out.quad([p(DECK, 1, top - 0.02), p(EDGE, 1, top - 0.02), p(EDGE, -1, top - 0.02), p(DECK, -1, top - 0.02)], whole('white'), STEEL);
    out.quad([p(DECK, -1, top - 0.6), p(EDGE, -1, top - 0.25), p(EDGE, 1, top - 0.25), p(DECK, 1, top - 0.6)], whole('white'), STEEL);
    out.quad([p(EDGE, 1, top - 0.25), p(DECK, 1, top - 0.6), p(DECK, 1, top - 0.02), p(EDGE, 1, top - 0.02)].reverse(), whole('white'), STEEL);
    out.quad([p(DECK, -1, top - 0.6), p(EDGE, -1, top - 0.25), p(EDGE, -1, top - 0.02), p(DECK, -1, top - 0.02)].reverse(), whole('white'), STEEL);
  }
  for (const r of [DECK + 1.35, DECK + 2.7, EDGE]) ring(out, center, 48, 0, [[r - 0.12, top - 0.24], [r, top - 0.24], [r, top], [r - 0.12, top], [r - 0.12, top - 0.24]], 'white', STEEL);
  const bar = (p, q, wide, y, color) => {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [-(q[1] - p[1]) / length * wide / 2, (q[0] - p[0]) / length * wide / 2];
    out.quad([push(p, n, 1), push(q, n, 1), push(q, n, -1), push(p, n, -1)].map(c => at(c, y)), whole('white'), linear(color));
  };
  const corners = [0, 1, 2].map(i => polar(...center, 9.5, i * Math.PI * 2 / 3));
  corners.forEach((p, i) => bar(p, corners[(i + 1) % 3], 1.3, top + 0.06 + i * 0.01, '#e0a21c'));
  const [x, z] = center;
  bar([x - 2, z - 1.3], [x + 2, z - 1.3], 0.6, top + 0.06, '#f2f2ea'); bar([x - 2, z + 1.3], [x + 2, z + 1.3], 0.6, top + 0.06, '#f2f2ea'); bar([x, z - 1.3], [x, z + 1.3], 0.6, top + 0.07, '#f2f2ea');
  helipadRamp(out, top, ground);
  return out.data(name);
}

/** A narrow slab between two white parapets, from the deck down to the ground. */
function helipadRamp(out, top, ground) {
  const { center } = HELIPAD, { way, half, from, to, apron } = HELIPAD_RAMP, side = [-way[1], way[0]], PARTS = 10, THICK = 0.22, WALL = 0.95;
  const place = (s, a) => push(push(center, way, s), side, a), foot = Math.max(...[-half, 0, half].map(a => ground(place(to, a)))) + 0.1;
  const level = s => top + 0.02 + (foot - top) * Math.min(1, Math.max(0, (s - HELIPAD.radius - 0.7) / (to - HELIPAD.radius - 0.7))), white = weather(linear('#eceae3'), foot, top + WALL, 3);
  // Faces turn to the side they are said to look to.
  const face = (corners, [nx, ny, nz], color) => {
    const [a, b, , d] = corners, u = b.map((v, i) => v - a[i]), v = d.map((w, i) => w - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    out.quad(n[0] * nx + n[1] * ny + n[2] * nz < 0 ? corners.toReversed() : corners, whole('white'), color);
  };
  for (let i = 0; i < PARTS; i++) {
    const s = from + (to - from) * i / PARTS, t = from + (to - from) * (i + 1) / PARTS, wall = Math.max(s, HELIPAD.radius - 3.6);
    face([at(place(s, -half), level(s)), at(place(t, -half), level(t)), at(place(t, half), level(t)), at(place(s, half), level(s))], [0, 1, 0], linear('#77777a').map(v => v * 0.8));
    if (t <= wall) continue;
    for (const h of [-1, 1]) {
      const near = h * (half - THICK), far = h * half, out3 = [side[0] * h, 0, side[1] * h], low = q => Math.min(ground(place(q, far)) - 0.5, level(q) - 0.4), up = q => level(q) + WALL;
      face([at(place(wall, far), low(wall)), at(place(t, far), low(t)), at(place(t, far), up(t)), at(place(wall, far), up(wall))], out3, white);
      face([at(place(wall, near), level(wall)), at(place(t, near), level(t)), at(place(t, near), up(t)), at(place(wall, near), up(wall))], out3.map(v => -v), white);
      face([at(place(wall, near), up(wall)), at(place(t, near), up(t)), at(place(t, far), up(t)), at(place(wall, far), up(wall))], [0, 1, 0], white);
    }
  }
  for (const [s, turn] of [[to, 1], [HELIPAD.radius - 3.6, -1]]) for (const h of [-1, 1]) {
    const near = h * (half - THICK), far = h * half;
    face([at(place(s, near), Math.min(ground(place(s, far)), level(s)) - 0.5), at(place(s, far), Math.min(ground(place(s, far)), level(s)) - 0.5), at(place(s, far), level(s) + WALL), at(place(s, near), level(s) + WALL)], [way[0] * turn, 0, way[1] * turn], white);
  }
  // From its foot an apron runs out onto the slope, which falls towards the road.
  const SPLIT = 4, end = to + apron, across = i => -half + half * 2 * i / SPLIT, land = i => ground(place(end, across(i))) + 0.03, paving = linear('#77777a').map(v => v * 0.8);
  for (let i = 0; i < SPLIT; i++) {
    const a = across(i), b = across(i + 1);
    face([at(place(to, a), level(to)), at(place(end, a), land(i)), at(place(end, b), land(i + 1)), at(place(to, b), level(to))], [0, 1, 0], paving);
    face([at(place(end, a), land(i) - 0.5), at(place(end, b), land(i + 1) - 0.5), at(place(end, b), land(i + 1)), at(place(end, a), land(i))], [way[0], 0, way[1]], white);
  }
  for (const [i, h] of [[0, -1], [SPLIT, 1]]) {
    const a = across(i), low = s => ground(place(s, a)) - 0.5;
    face([at(place(to, a), low(to)), at(place(end, a), low(end)), at(place(end, a), land(i)), at(place(to, a), level(to))], [side[0] * h, 0, side[1] * h], white);
  }
}

export const polar = (x, z, r, a) => [x + Math.cos(a) * r, z + Math.sin(a) * r];
/** Quads round an axis. Angles fall so that faces look outward. */
export function ring(out, [x, z], sides, turn, profile, tile, color) {
  for (let i = 0; i < sides; i++) {
    const a = turn - i / sides * Math.PI * 2, b = turn - (i + 1) / sides * Math.PI * 2;
    for (let k = 1; k < profile.length; k++) {
      const [r0, y0] = profile[k - 1], [r1, y1] = profile[k];
      out.quad([at(polar(x, z, r0, a), y0), at(polar(x, z, r0, b), y0), at(polar(x, z, r1, b), y1), at(polar(x, z, r1, a), y1)], whole(tile), color);
    }
  }
}

/** One eight-sided roof with corners that sweep up. */
function sweptEaves(out, center, turn, inner, outer, y, rise, color) {
  const parts = 4, lift = t => 0.62 * Math.abs(t * 2 - 1) ** 2.4, [u0, v0, u1, v1] = whole('glaze');
  for (let i = 0; i < 8; i++) {
    const a = turn - i * Math.PI / 4, b = a - Math.PI / 4, side = (r, t, up) => at(along(polar(...center, r, a), polar(...center, r, b), t), up);
    const reach = t => outer * (1 + 0.05 * Math.abs(t * 2 - 1) ** 2);
    for (let k = 0; k < parts; k++) {
      const s = k / parts, t = (k + 1) / parts, middle = inner + (outer - inner) * 0.5, u = v => u0 + (u1 - u0) * v, vm = (v0 + v1) / 2;
      const lip = v => y + lift(v), fold = v => y + rise * 0.36 + lift(v) * 0.3;
      const shine = color.map(v => v * 1.12), dull = color.map(v => v * 0.8);
      out.quad([side(reach(s), s, lip(s)), side(reach(t), t, lip(t)), side(middle, t, fold(t)), side(middle, s, fold(s))], [u(s), vm, u(t), v1], shine);
      out.quad([side(middle, s, fold(s)), side(middle, t, fold(t)), side(inner, t, y + rise), side(inner, s, y + rise)], [u(s), v0, u(t), vm], dull);
      out.quad([side(reach(s), s, lip(s) - 0.34), side(reach(t), t, lip(t) - 0.34), side(reach(t), t, lip(t)), side(reach(s), s, lip(s))], [u(s), v0 + (v1 - v0) * 0.8, u(t), v1], color.map(v => v * 1.2));
      out.quad([side(inner, s, y - 0.1), side(inner, t, y - 0.1), side(reach(t), t, lip(t) - 0.34), side(reach(s), s, lip(s) - 0.34)], whole('white'), mix(RED, CREAM, 0.25).map(v => v * 0.75));
    }
    const spine = [[inner, y + rise + 0.12], [inner + (outer - inner) * 0.5, y + rise * 0.36 + 0.34], [outer * 1.07, y + 0.95]], direction = [Math.cos(a), Math.sin(a)], across = [-direction[1], direction[0]];
    for (let k = 1; k < 3; k++) {
      const p = polar(...center, spine[k - 1][0], a), q = polar(...center, spine[k][0], a), y0 = spine[k - 1][1], y1 = spine[k][1], w = 0.14;
      out.quad([at(push(q, across, -w), y1), at(push(q, across, w), y1), at(push(p, across, w), y0), at(push(p, across, -w), y0)].reverse(), whole('white'), GOLD);
      out.quad([at(push(p, across, w), y0 - 0.4), at(push(q, across, w), y1 - 0.4), at(push(q, across, w), y1), at(push(p, across, w), y0)].reverse(), whole('white'), GOLD.map(v => v * 0.6));
      out.quad([at(push(q, across, -w), y1 - 0.4), at(push(p, across, -w), y0 - 0.4), at(push(p, across, -w), y0), at(push(q, across, -w), y1)].reverse(), whole('white'), GOLD.map(v => v * 0.6));
    }
  }
}

export const PAGODA_TIERS = 9;
function pagoda(name, center, base, { ground }) {
  const out = new Geometry(), turn = Math.PI / 8, tier = 3.55, low = Math.min(...Array.from({ length: 8 }, (_, i) => ground(polar(...center, 8, i * Math.PI / 4))));
  const stone = weather(linear('#d9d4c4'), low, base + 40, 2);
  ring(out, center, 8, turn, [[8.2, Math.min(low, base) - 1.5], [8.2, base + 1.1], [0.1, base + 1.1]], 'blank', stone);
  const terrace = Math.min(low + 5, base - 3);
  if (terrace > low + 1) {
    ring(out, center, 8, turn, [[11.5, low - 3], [11.5, terrace], [8, terrace]], 'blank', stone);
    ring(out, center, 8, turn, [[11.3, terrace], [11.3, terrace + 1], [11, terrace + 1], [11, terrace]], 'white', CREAM);
  }
  ring(out, center, 8, turn, [[7.9, base + 1.1], [7.9, base + 2], [7.65, base + 2], [7.65, base + 1.1]], 'white', CREAM);
  for (let level = 0; level < PAGODA_TIERS; level++) {
    const y = base + 1.1 + level * tier, wall = 4.1 - level * 0.2, posts = wall + 0.95, eaves = posts + 1.35;
    ring(out, center, 8, turn, [[wall, y], [wall, y + tier]], 'pagoda', corner => CREAM.map(v => v * (corner[1] > y + 1 ? 0.8 : 1)));
    if (level) {
      ring(out, center, 8, turn, [[wall, y - 0.05], [posts + 0.3, y - 0.05], [posts + 0.3, y + 0.18], [wall, y + 0.18]], 'white', RED.map(v => v * 0.7));
      ring(out, center, 8, turn, [[posts + 0.12, y + 0.55], [posts + 0.12, y + 0.95], [posts - 0.02, y + 0.95], [posts - 0.02, y + 0.55]], 'white', CREAM);
    }
    for (let i = 0; i < 8; i++) {
      const a = turn - i * Math.PI / 4, b = a - Math.PI / 4;
      for (const t of level ? [0] : [0, 1 / 3, 2 / 3]) {
        const p = along(polar(...center, posts, a), polar(...center, posts, b), t);
        ring(out, p, 5, 0, [[t ? 0.13 : 0.2, y], [t ? 0.13 : 0.2, y + tier - 0.75]], 'white', RED);
      }
      const p = polar(...center, posts + 0.08, a), q = polar(...center, posts + 0.08, b);
      out.quad([at(p, y + tier - 1.25), at(q, y + tier - 1.25), at(q, y + tier - 0.7), at(p, y + tier - 0.7)], whole('white'), linear('#1f6f55'));
    }
    sweptEaves(out, center, turn, wall * (level === PAGODA_TIERS - 1 ? 0.12 : 0.93), eaves, y + tier - 0.72, level === PAGODA_TIERS - 1 ? 2.6 : 0.95, GLAZE);
  }
  const top = base + 1.1 + PAGODA_TIERS * tier + 1.7;
  ring(out, center, 8, turn, [[0.75, top], [0.95, top + 0.35], [0.45, top + 0.7], [0.85, top + 1.2], [0.85, top + 1.6], [0.35, top + 2], [0.6, top + 2.4], [0.2, top + 2.9], [0.03, top + 5]], 'white', GOLD);
  return out.data(name);
}

function templeHall(out, prism, context, random) {
  walls(out, prism, 'staff', { ...context, random, tint: CREAM });
  mappedRoof(out, prism, prism.top, linear('#c4c6ba'));
  parapet(out, prism.loop, prism.top, 0.9, 1, () => GLAZE, () => RED);
  for (const { a, b, n, length } of edgesOf(prism.loop)) if (length > 5) for (let i = 0, count = Math.round(length / 3.5); i <= count; i++) {
    ring(out, push(along(a, b, i / count), n, 0.5), 6, 0, [[0.26, prism.base - 1], [0.26, prism.top - 0.4]], 'white', RED);
  }
  const main = edgesOf(prism.loop).reduce((p, q) => q.length > p.length ? q : p), xs = prism.loop.map(p => p[0]), zs = prism.loop.map(p => p[1]);
  const middle = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2], wide = 13, deep = 7, y = prism.top;
  box(out, middle, main.d, [wide, deep, 3], y, 'white', CREAM);
  const corner = (s, t) => push(push(middle, main.d, s * wide / 2), main.n, t * deep / 2);
  hippedRoof(out, [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)], y + 3, y + 6.2, 1.6, 'glaze', GLAZE);
}

/** Genting Grand's round crown with its name on two sides. */
function grandCrown(name, center, radius, base, height, drumTop) {
  const out = new Geometry(), cream = linear('#fff3da'), sides = 32;
  ring(out, center, sides, 0, [[radius, base], [radius, base + height * 0.12]], 'white', cream.map(v => v * 0.7));
  ring(out, center, sides, 0, [[radius - 0.8, base + height * 0.12], [radius - 0.8, base + height * 0.86]], 'white', linear('#5d6f72'));
  ring(out, center, sides, 0, [[radius - 0.8, base + height * 0.86], [radius + 1.1, base + height * 0.9], [radius + 1.1, base + height], [radius * 0.5, base + height]], 'white', cream);
  ring(out, center, sides, 0, [[radius * 0.5, drumTop + 1], [radius + 0.6, drumTop + 1.2], [radius + 0.6, drumTop + 2], [radius * 0.92, drumTop + 2.2], [radius * 0.55, drumTop + 4], [0.1, drumTop + 4.8]], 'white', corner => corner[1] > drumTop + 2.1 ? linear('#d9a441') : cream);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    box(out, polar(...center, radius - 0.3, a), [-Math.sin(a), Math.cos(a)], [0.7, 1, height * 0.86], base, 'white', cream);
  }
  ring(out, center, 6, 0, [[0.25, drumTop + 4.6], [0.06, drumTop + 13]], 'white', [0.8, 0.8, 0.8]);
  return out.data(name);
}
function grandSign(name, center, radius, y) {
  const out = new Geometry(), steps = 8, arc = 1.7, tall = radius * arc / 5, [u0, v0, u1, v1] = whole('grand');
  for (const facing of [Math.PI / 2, -Math.PI / 2]) for (let i = 0; i < steps; i++) {
    const s = i / steps, t = (i + 1) / steps, a = polar(...center, radius, facing + arc * (0.5 - s)), b = polar(...center, radius, facing + arc * (0.5 - t));
    out.quad([at(a, y), at(b, y), at(b, y + tall), at(a, y + tall)], [u0 + (u1 - u0) * s, v0, u0 + (u1 - u0) * t, v1], [1, 1, 1]);
  }
  return out.data(name);
}

/** Builds each prism with `build(prism, context)`; the context tells which walls a neighbour hides or already draws. */
export function raise(prisms, ground, build = building) {
  const boundsOf = loop => [Math.min(...loop.map(p => p[0])), Math.max(...loop.map(p => p[0])), Math.min(...loop.map(p => p[1])), Math.max(...loop.map(p => p[1]))];
  for (const prism of prisms) prism.box = boundsOf(prism.loop);
  return prisms.map((prism, index) => {
    const [x0, x1, z0, z1] = prism.box, near = prisms.filter((other, i) => i !== index && other.box[0] < x1 + 1 && other.box[1] > x0 - 1 && other.box[2] < z1 + 1 && other.box[3] > z0 - 1);
    // Two blocks may share an outline edge that faces the same way; only the first draws that wall.
    const earlier = prisms.slice(0, index).filter(o => near.includes(o)).flatMap(o => edgesOf(o.loop).map(edge => ({ ...edge, base: o.base, top: o.top })));
    const onEdge = ({ a, n, d, length }, p) => {
      const dx = p[0] - a[0], dz = p[1] - a[1], along = dx * d[0] + dz * d[1];
      return Math.abs(dx * n[0] + dz * n[1]) < 0.05 && along > -0.05 && along < length + 0.05;
    };
    const covered = (points, n, y0, y1) => near.some(o => o.top >= y1 && o.base <= y0 + 0.5 && points.every(p => inside(push(p, n, 0.3), o.loop)))
      || points.every(p => earlier.some(e => e.top >= y1 - 0.05 && e.base <= y0 + 0.5 && e.n[0] * n[0] + e.n[1] * n[1] > 0.99 && onEdge(e, p)));
    /** Whether an earlier block already draws part of this wall. */
    const flush = (points, n, y0, y1) => points.some(p => earlier.some(e => e.top > y0 && e.base < y1 && e.n[0] * n[0] + e.n[1] * n[1] > 0.99 && onEdge(e, p)));
    return build(prism, { ground, covered, flush });
  });
}

/** Mapped as a roof only: the covered walk up the slope beside the Chin Swee cable car station. */
export const COVERED_WALK = 'building_244';
/** Also a roof on the map: that of the station. The hall of the cable cars stands on it, so it ends at their floor. */
export const STATION_ROOF = { name: 'building_134', top: 254.6 };
const WALK_HEIGHT = 4.2;
/** A roof that follows the slope, on posts. */
export function coveredWalk({ name, loop }, ground) {
  const out = new Geometry(), rows = [-3, 0, 3], roof = linear('#8c4a3c'), under = linear('#6d6a62'), post = linear('#c9c4b6');
  // The mean of the ground around a place, but clear of the highest of it.
  const heightAt = ([x, z]) => { const around = rows.flatMap(i => rows.map(k => ground([x + i, z + k]))).filter(Number.isFinite); return Math.max(around.reduce((sum, y) => sum + y, 0) / around.length, ground([x, z]) - 1) + WALK_HEIGHT; };
  const triangle = (corners, lower, color) => {
    const [a, b, c] = corners.map(p => [p[0], heightAt(p) - lower, p[1]]), p = b.map((v, i) => v - a[i]), q = c.map((v, i) => v - a[i]);
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], length = Math.hypot(...n), first = out.positions.length / 3;
    if (length < 1e-6) return;
    const [u0, v0, u1, v1] = whole('white');
    for (const corner of [a, b, c]) { out.positions.push(...corner); out.normals.push(...n.map(v => v / length)); out.uvs.push((u0 + u1) / 2, (v0 + v1) / 2); out.colors.push(...color); }
    out.indices.push(first, first + 1, first + 2);
  };
  // Small pieces follow the ground.
  const cover = corners => {
    const sides = corners.map((p, i) => Math.hypot(corners[(i + 1) % 3][0] - p[0], corners[(i + 1) % 3][1] - p[1])), i = sides.indexOf(Math.max(...sides)), [a, b, c] = [0, 1, 2].map(k => corners[(i + k) % 3]);
    if (sides[i] > 5) { const middle = along(a, b, 0.5); cover([a, middle, c]); cover([middle, b, c]); return; }
    const down = areaOf([a, b, c]) > 0;
    triangle(down ? [a, c, b] : [a, b, c], 0, roof);
    triangle(down ? [a, b, c] : [a, c, b], 0.3, under);
  };
  for (const face of ShapeUtils.triangulateShape(loop.map(p => new Vector2(...p)), [])) cover(face.map(i => loop[i]));
  const inner = offsetLoop(loop, -0.5);
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length], c = inner[i], d = inner[(i + 1) % loop.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]), pieces = Math.max(1, Math.ceil(length / 4)), posts = Math.floor(length / 7);
    for (let k = 0; k < pieces; k++) { const p = along(a, b, k / pieces), q = along(a, b, (k + 1) / pieces), y = heightAt(p), z = heightAt(q); out.quad([at(p, y - 0.3), at(q, z - 0.3), at(q, z), at(p, y)], whole('white'), roof); }
    for (let k = 0; k < posts; k++) { const p = along(c, d, (k + 0.5) / posts), foot = ground(p) - 0.5; box(out, p, [1, 0], [0.22, 0.22, heightAt(p) - 0.3 - foot], foot, 'white', post); }
  });
  return out.data(name);
}

export async function buildResort({ gltf, readPrimitive, heightAt }) {
  const source = groundReader(gltf, readPrimitive), prisms = [], landmarks = new Map();
  // The land beside the car park at the Papan Suhu and the small roads was cut after the source was made. With `heightAt`, walls there reach down to it.
  const ground = p => heightAt && outsideSideRoads(...p) < 20 ? Math.min(source(p), heightAt(...p)) : source(p);
  for (const node of gltf.nodes) {
    if (node.name.startsWith('building_') || node.name.startsWith('Landmark_FirstWorld')) prisms.push(readPrism(gltf, readPrimitive, node));
    else if (node.name.startsWith('Landmark_')) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const primitive of gltf.meshes[node.mesh].primitives) readPrimitive(node, primitive).positions.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
      landmarks.set(node.name, { min, max, center: [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2] });
    }
  }
  // The map holds this block twice, as a footprint and as a part.
  prisms.splice(prisms.findIndex(p => p.name === GRAND_TWIN), 1);
  const [walk] = prisms.splice(prisms.findIndex(p => p.name === COVERED_WALK), 1);
  for (const { name, top } of [STATION_ROOF, CARPARK_DECK]) {
    const i = prisms.findIndex(p => p.name === name), { loop, base } = prisms[i];
    prisms[i] = makePrism({ name, outline: loop, base, top });
  }
  const meshes = raise(prisms, ground, (prism, context) => prism.name.startsWith('Landmark') ? firstWorldTower(prism, context, +prism.name.at(-1) - 1) : building(prism, context));
  meshes.push(coveredWalk(walk, ground), helipad('Landmark_Helipad', ground));
  const tower = landmarks.get('Landmark_ChinSwee_Pagoda'), crown = landmarks.get('Landmark_GentingGrand_Crown'), sign = 'Landmark_GentingGrand_Sign';
  meshes.push(pagoda('Landmark_ChinSwee_Pagoda', tower.center, tower.min[1], { ground }));
  const radius = (crown.max[0] - crown.min[0]) / 2, height = crown.max[1] - crown.min[1];
  meshes.push(grandCrown('Landmark_GentingGrand_Crown', crown.center, radius, crown.min[1], height, prisms.find(p => p.name === GRAND_DRUM).top), grandSign(sign, crown.center, radius + 1.25, crown.min[1] + 0.6));
  return { material: { name: 'Resort', texture: await buildAtlas(), mimeType: 'image/webp', roughness: 0.82, doubleSided: false }, meshes: meshes.map(openTunnels) };
}
