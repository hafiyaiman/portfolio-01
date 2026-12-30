// Resort buildings of the Genting loop: rebuilt facades on the mapped footprints, First World's rainbow
// slabs, Genting Grand's crown and the Chin Swee pagoda, all with one texture atlas.
import sharp from 'sharp';
import { ShapeUtils, Vector2 } from 'three';
import { yardAt } from '../../components/game/environment/hotelDrive.ts';
import { halfAt, resortFrame, roadLength } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { cut, openPieces, openTunnels } from '../climb/tunnels.mjs';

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

const ATLAS = 2048, ATLAS_HIGH = 2560, PAD = 16;
/** Outer rectangles in the atlas. The usable tile is PAD smaller on every side. */
const LAYOUT = {
  balcony: [0, 0, 512, 512], balconyTop: [512, 0, 512, 512], punched: [1024, 0, 512, 512], punchedTop: [1536, 0, 512, 512],
  ribbon: [0, 512, 512, 512], ribbonTop: [512, 512, 512, 512], rainbow: [1024, 512, 512, 512], carpark: [1536, 512, 512, 512],
  staff: [0, 1024, 512, 512], mall: [512, 1024, 512, 512], gable: [1024, 1024, 512, 512], blank: [1536, 1024, 512, 256],
  gopuram: [1536, 1280, 256, 128], restoran: [1792, 1280, 256, 64], kedai: [1792, 1344, 256, 64], hotel: [1792, 1408, 256, 64], dewan: [1792, 1472, 256, 64], minyak: [1536, 1408, 256, 64], polis: [1536, 1472, 256, 64],
  shopUpper: [0, 1536, 512, 256], shopGround: [512, 1536, 512, 256], lobby: [1024, 1536, 512, 256], roof: [1536, 1536, 256, 256], clay: [1792, 1536, 256, 256],
  mallGround: [0, 1792, 512, 256], firstWorld: [512, 1792, 768, 128], grand: [1280, 1792, 512, 128], pagoda: [1792, 1792, 256, 256],
  band: [512, 1920, 256, 128], white: [768, 1920, 128, 128], tank: [896, 1920, 128, 128], zinc: [1024, 1920, 256, 128], glaze: [1280, 1920, 256, 128], plant: [1536, 1920, 256, 128],
  suites: [0, 2048, 512, 512], hotelGlass: [512, 2048, 512, 256], hotelDoors: [1024, 2048, 512, 256], hotelName: [1536, 2048, 512, 128], stucco: [512, 2304, 256, 256], coffer: [768, 2304, 256, 256], curtains: [1024, 2304, 512, 256],
};
export const TILES = Object.fromEntries(Object.entries(LAYOUT).map(([name, [x, y, w, h]]) =>
  [name, [(x + PAD) / ATLAS, (y + PAD) / ATLAS_HIGH, (x + w - PAD) / ATLAS, (y + h - PAD) / ATLAS_HIGH]]));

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

// Highlands Hotel and the hotels beside it, after photos: near-square windows of green glass sunk in white walls, dark glass in groups of four, doors in arches of rose-brown brick, render, a ceiling with oval rings, and high windows with curtains.
const suites = random => rect(0, 0, 480, 480, '#f1f2ee') + grid(4, 4, 120, 120, () => rect(18, 22, 84, 80, '#c3c7c4') + rect(18, 22, 84, 9, '#8d9391') + rect(24, 31, 72, 66, ['#6f8580', '#7c918b', '#64797a'][Math.floor(random() * 3)]) + rect(24, 31, 72, 24, '#94a8a2') + (random() < 0.4 ? rect(24, 31, 20 + random() * 16, 66, '#d5d6cb') : '') + rect(59, 31, 3, 66, '#e3e6e2') + rect(18, 97, 84, 6, '#fdfdfa') + rect(18, 103, 84, 3, '#b3b6b1'));
const hotelGlass = random => rect(0, 0, 480, 224, '#1c2125') + grid(4, 1, 120, 224, () => rect(4, 4, 112, 216, '#262e34') + rect(4, 4, 112, 90, '#2f3a42') + `<path d="M${10 + random() * 30} 4h26l-34 216h-14z" fill="#3b4850" opacity=".55"/>` + rect(4, 150, 112, 4, '#14181b') + rect(4, 154, 112, 66, '#232a2f') + (random() < 0.5 ? rect(16, 168 + random() * 14, 60, 3, '#56605f') : '') + rect(0, 0, 4, 224, '#6f7278') + rect(116, 0, 4, 224, '#5d6066')) + rect(0, 0, 480, 4, '#6f7278') + rect(0, 220, 480, 4, '#84878d');
const hotelDoors = random => rect(0, 0, 480, 224, '#a4705c') + Array.from({ length: 28 }, (_, r) => rect(0, r * 8, 480, 1.5, '#8a5a49') + Array.from({ length: 20 }, (_, c) => rect(c * 24 + r % 2 * 12, r * 8, 1.5, 8, '#8a5a49') + (random() < 0.3 ? rect(c * 24 + r % 2 * 12 + 1.5, r * 8 + 1.5, 22, 6.5, '#b88470') : '')).join('')).join('') + rect(0, 0, 480, 14, '#d9d2c6') + grid(3, 1, 160, 224, () => '<path d="M26 224V96q0-62 54-62t54 62v128z" fill="#d6c6b2"/><path d="M34 224V98q0-54 46-54t46 54v126z" fill="#23282a"/>' + '<path d="M40 98q0-48 40-48t40 48z" fill="#d9b678"/>' + [50, 65, 80, 95, 110].map(x => rect(x - 1, 48, 2, 50, '#4a3a2c')).join('') + rect(34, 98, 92, 5, '#5b4636') + rect(78, 103, 4, 121, '#6b5442') + rect(42, 112, 32, 104, '#39423f') + rect(86, 112, 32, 104, '#39423f') + rect(71, 160, 3, 22, '#d9b25e') + rect(86, 160, 3, 22, '#d9b25e') + rect(4, 70, 10, 18, '#f0dfae'));
const stucco = () => rect(0, 0, 224, 224, '#f2f2ee') + rect(0, 111, 224, 1.5, '#d7d8d4') + rect(111, 0, 1.5, 224, '#dcddd9');
const coffer = () => rect(0, 0, 224, 224, '#ecebe4') + rect(0, 0, 224, 5, '#c5c4bc') + rect(0, 0, 5, 224, '#c5c4bc') + [[92, 66, '#b9b9b2'], [86, 60, '#f7f6f0'], [70, 45, '#8f9a8c'], [64, 40, '#f3f2ea'], [44, 25, '#c4c3b9'], [40, 22, '#fffbe8']].map(([a, b, fill]) => `<ellipse cx="114" cy="114" rx="${a}" ry="${b}" fill="${fill}"/>`).join('');
const curtains = random => rect(0, 0, 480, 224, '#7d7f86') + grid(4, 1, 120, 224, () => rect(5, 6, 110, 212, '#39444a') + Array.from({ length: 11 }, (_, i) => rect(5 + i * 10, 6, 10, 212, ['#cfc7b0', '#ddd6c2', '#bdb49c'][(i + Math.floor(random() * 2)) % 3])).join('') + (random() < 0.6 ? rect(48 + random() * 10, 6, 22, 212, '#2c363c') : '') + rect(5, 6, 110, 14, '#4b565b', 'opacity=".7"') + rect(5, 74, 110, 3, '#7d7f86'));
Object.assign(ART, {
  suites: { draw: suites, ledges: [106, 226, 346, 466].map(y => [y, 0.25, 34]) }, hotelGlass: { draw: hotelGlass, ledges: [], clampY: true, mottle: 0.05 }, hotelDoors: { draw: hotelDoors, ledges: [], clampY: true, mottle: 0.1 },
  hotelName: { draw: () => lettering('HIGHLANDS HOTEL', 480, 96, '#f4f4f0', '#b98a2e', 20), ledges: [], clampY: true, mottle: 0.05 },
  stucco: { draw: stucco, ledges: [[0, 0.22, 120]], clampY: true, mottle: 0.16 }, coffer: { draw: coffer, ledges: [], mottle: 0.06 }, curtains: { draw: curtains, ledges: [], clampY: true, mottle: 0.06 },
});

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
  const atlas = Buffer.alloc(ATLAS * ATLAS_HIGH * 3, 210);
  for (const [name, [left, top, width, height]] of Object.entries(LAYOUT)) {
    const w = width - PAD * 2, h = height - PAD * 2, pixels = await drawTile(name, w, h);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const sx = (x - PAD + w) % w, sy = ART[name].clampY ? clamp(y - PAD, 0, h - 1) : (y - PAD + h) % h;
      pixels.copy(atlas, ((top + y) * ATLAS + left + x) * 3, (sy * w + sx) * 3, (sy * w + sx) * 3 + 3);
    }
  }
  return sharp(atlas, { raw: { width: ATLAS, height: ATLAS_HIGH, channels: 3 } }).webp({ quality: 84, effort: 5 }).toBuffer();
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

/** The low block of Highlands Hotel stands on the real road along its front. It is cut back to this line, in metres of `yardAt`; the first and last place lie outside it. Its map height is far too much: the real one ends at `top`. */
export const HOTEL_FRONT = { name: 'building_9b74b550-5be4-4891-9465-810f34c1b566_part_1', top: 488.8, line: [[-40, -12.85], [95.8, -12.85], [107, -14.2], [117.5, -17.1], [124, -22], [127, -28], [131.6, -32.2], [146, -38.7], [156, -43.3], [162, -45.6], [167.8, -46], [174.5, -49.9], [190, -52]] };
/** Low troughs with hedges before its wall, from left to right, in metres along the car park. */
export const HOTEL_TROUGHS = [[155.2, 147.8], [146.2, 139.3], [137.7, 130.6]];
/** The part of an outline behind a line that crosses it twice. */
function setBack(loop, line) {
  const front = line.map(([u, v]) => { const { x, z } = yardAt(u, v); return [x, z]; });
  const cuts = edgesOf(loop).flatMap(({ a, d, length }, i) => edgesOf(front).slice(0, -1).flatMap((piece, k) => {
    const [ex, ez] = piece.d, across = d[0] * ez - d[1] * ex, px = piece.a[0] - a[0], pz = piece.a[1] - a[1], s = (px * ez - pz * ex) / across, t = (px * d[1] - pz * d[0]) / across;
    return s > 0 && s < length && t > 0 && t < piece.length ? [{ i, k, p: push(a, d, s) }] : [];
  }));
  if (cuts.length !== 2) throw new Error(`the front crosses the outline ${cuts.length} times`);
  // Outlines run against the line along their front, so what lies behind it follows on its first place.
  const [from, to] = cuts.sort((a, b) => a.k - b.k), behind = [];
  for (let i = from.i; i !== to.i;) behind.push(loop[i = (i + 1) % loop.length]);
  return [...behind, to.p, ...front.slice(from.k + 1, to.k + 1).reverse(), from.p];
}
/** An outline with other corners, in metres of `yardAt`: each cut names neighbours that go, and what comes in their place. */
function recut(loop, cuts) {
  const place = ([u, v]) => { const { x, z } = yardAt(u, v); return [x, z]; }, gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  for (const { gone, come } of cuts) {
    const old = gone.map(place), stays = p => old.every(q => gap(p, q) > 0.2), first = loop.findIndex((p, i) => !stays(p) && stays(loop.at(i - 1))), turned = [...loop.slice(first), ...loop.slice(0, first)], rest = turned.slice(gone.length), added = come.map(place);
    if (first < 0 || !rest.every(stays)) throw new Error('the outline has other corners');
    if (gap(rest.at(-1), added[0]) > gap(rest.at(-1), added.at(-1))) added.reverse();
    loop = [...rest, ...added];
  }
  return loop;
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
  suites: { tile: 'suites', top: 'suites', bay: 3.5, floor: 3.1, ground: null, relief: null, cornice: 0.35 },
  mall: { tile: 'mall', top: 'mall', bay: 4, floor: 4, ground: 'mallGround', groundHeight: 5.5, relief: 'pilaster', cornice: 0.6 },
  shop: { tile: 'shopUpper', top: 'shopUpper', bay: 4.6, floor: 3.4, columns: 3, rows: 1, ground: 'shopGround', groundHeight: 3.8, relief: null, cornice: 0.8 },
};
const TINTS = {
  balcony: ['#ffffff', '#fff3da', '#f6e6da', '#eef3ea'], punched: ['#ffeec4', '#fff8ea', '#f8dcbe', '#f3e0d6'], ribbon: ['#fffdf4', '#f4ecd8', '#eef0ee'], carpark: ['#f0f0e6', '#e0ddd0'],
  suites: ['#ffffff'], staff: ['#fff3d6', '#f3dcc0', '#e4ecdf', '#ffffff'], mall: ['#fff0d8', '#f6dcbc', '#ffffff', '#f4e6d4'], shop: ['#ffffff', '#fbe3bd', '#d8e8df', '#f7d8cb'],
};
const ACCENTS = ['#b5533a', '#d09a3c', '#4c8096', '#7f9a58', '#9c4b45', '#e9dcc0'];

// Colours of the blocks around the car park, read by eye from a photo of the resort.
const LOOKS = {
  // Highlands Hotel and Genting Grand are white, and their low fronts have grey trim.
  'building_9b74b550-5be4-4891-9465-810f34c1b566_part_0': { kind: 'suites', tint: '#fbfcf8', trim: '#a3a5aa', roof: '#b9bbb8' },
  'building_9b74b550-5be4-4891-9465-810f34c1b566_part_1': { kind: 'mall', tint: '#f4f4f0', accent: '#9b9ca3', roof: '#a9aba9' },
  'building_3be171ad-eda3-477c-8eca-b9b270a80236_part_2': { kind: 'ribbon', tint: '#fbfcf8', trim: '#a3a5aa', roof: '#b9bbb8' },
  'building_3be171ad-eda3-477c-8eca-b9b270a80236_part_4': { kind: 'suites', tint: '#fbfcf8', trim: '#a3a5aa', roof: '#b9bbb8' },
  'building_3be171ad-eda3-477c-8eca-b9b270a80236_part_5': { kind: 'suites', tint: '#fbfcf8', trim: '#a3a5aa', roof: '#b9bbb8' },
  // White hotel with red pillars, green slabs and a green roof.
  building_136: { kind: 'balcony', tint: '#fbfaf4', accent: '#b23a34', slab: '#2f7f5c', trim: '#25805a', roof: '#4f8a68' },
  // The low block in front of it: red pillars, ochre slabs, a dark mossy roof.
  building_246: { kind: 'balcony', tint: '#fbf8ee', accent: '#b04a3c', slab: '#c09a58', trim: '#b89252', roof: '#4d6654' },
  // Cream hotel with grey-blue slabs and roof edge.
  building_114: { kind: 'balcony', tint: '#ffedb8', accent: '#f2dca4', slab: '#8fb0cc', trim: '#7f9fc4', roof: '#d3d6d2' },
  building_148: { kind: 'carpark', tint: '#f6f6ee', accent: '#dedcd2', roof: '#8b8e8e' },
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
export function walls(out, prism, kind, { ground, covered, flush, random, tint, look = {}, top: roofTop = prism.top }) {
  const style = prism.plain ? { ...STYLES[kind], relief: null, cornice: 0 } : STYLES[kind], { columns = 4, rows = 4 } = style, seed = random() * 9, drawn = ACCENTS[Math.floor(random() * ACCENTS.length)], accent = linear(look.accent ?? drawn);
  const longest = Math.max(...edgesOf(prism.loop).map(e => e.length)), painted = random() < 0.45 || Boolean(look.accent);
  for (const edge of edgesOf(prism.loop)) {
    if (prism.skip?.(edge)) continue;
    const top = prism.level ? Math.max(prism.level(edge.a), prism.level(edge.b)) : roofTop, bare = prism.bare?.(edge);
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
      if (gable || length < 9 || isCore(i) || bare) continue;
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

/**
 * The low front of Highlands Hotel along the road, after the user's photos of it. From left to right as one faces it: a grey duct in the corner beside Genting Grand,
 * an arcade before a white wall, a wide arch to drive in, a porch under a gable with the name, and large windows behind a fence of grey slats. Two bands of white and a row of dark windows run above all of them.
 * Places are metres along the car park (`u`, which grows to the left here) and metres `o` out from the wall.
 */
const FRONT = { from: 161.5, columns: [156, 147, 138.5, 129.8], arch: [129.8, 119.6], porch: [[120.5, -16.2], [99.5, -11.9]], open: [129.8, 99.5], deep: 5, low: -13.5 };
const HOTEL_WHITE = linear('#f4f4f0'), HOTEL_GREY = linear('#9d9c99'), HOTEL_DARK = linear('#81807d'), HOTEL_FLOOR = linear('#a9a7a0');
/** A place of the front, `o` metres out from its wall. */
export const hotelFrontAt = (() => {
  const line = HOTEL_FRONT.line, normal = line.slice(1).map(([u, v], i) => { const du = u - line[i][0], dv = v - line[i][1], long = Math.hypot(du, dv); return [-dv / long, du / long]; });
  // Corners are mitred, so that what runs along the front has no gaps there.
  const corner = line.map((_, i) => { const a = normal[Math.max(0, i - 1)], b = normal[Math.min(normal.length - 1, i)], k = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / k, (a[1] + b[1]) / k]; });
  return (u, o = 0) => {
    const i = clamp(line.findIndex(p => p[0] > u) - 1, 0, line.length - 2), t = (u - line[i][0]) / (line[i + 1][0] - line[i][0]), { x, z } = yardAt(...[0, 1].map(k => line[i][k] + (line[i + 1][k] - line[i][k]) * t + (corner[i][k] + (corner[i + 1][k] - corner[i][k]) * t) * o));
    return [x, z];
  };
})();
/** Whether an edge of its outline lies along that front. */
const isHotelFront = ({ a, b }) => { const p = along(a, b, 0.5); return [a, b, p].every(q => HOTEL_FRONT.line.slice(1).some((to, i) => { const [m, n] = [HOTEL_FRONT.line[i], to].map(([u, v]) => { const { x, z } = yardAt(u, v); return [x, z]; }), long = Math.hypot(n[0] - m[0], n[1] - m[1]), dx = q[0] - m[0], dz = q[1] - m[1], s = (dx * (n[0] - m[0]) + dz * (n[1] - m[1])) / long; return s > -0.1 && s < long + 0.1 && Math.abs(dx * (n[1] - m[1]) - dz * (n[0] - m[0])) / long < 0.1; })); };

function hotelFront(out, prism) {
  const TOP = prism.top, { from, columns, arch, porch, open, deep, low } = FRONT, W = HOTEL_WHITE, G = HOTEL_GREY, D = HOTEL_DARK, line = HOTEL_FRONT.line;
  const spot = (u, o, y) => at(hotelFrontAt(u, o), y), level = (u, o = 0) => roadSurfaceHeightAt(...hotelFrontAt(u, Math.max(o, 2.6))) + 0.12;
  /** A face that looks a given way, whatever the order of its corners. */
  const face = (corners, uv, color, way) => {
    const [a, b, c, d] = corners, p = c.map((v, i) => v - a[i]), q = d.map((v, i) => v - b[i]), n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    if (n[0] * way[0] + n[1] * way[1] + n[2] * way[2] >= 0) out.quad(corners, uv, color); else out.quad([b, a, d, c], [uv[2], uv[1], uv[0], uv[3]], color);
  };
  const UPWARD = [0, 1, 0], DOWNWARD = [0, -1, 0], outward = u => { const [a, b] = [hotelFrontAt(u, 0), hotelFrontAt(u, 1)]; return [b[0] - a[0], 0, b[1] - a[1]]; };
  /** Render, in the part of its tile that a face of this size covers. */
  const render = (long, tall, seed = 0) => { const wide = clamp(long / 6, 0.04, 1), high = clamp(tall / 6, 0.04, 1), shift = (Math.sin(seed * 12.9) * 0.5 + 0.5); return part('stucco', 1, 1, (1 - wide) * shift, (1 - high) * (1 - shift), wide, high); };
  /** Pieces from left to right between two places, broken where the front turns. */
  const pieces = (left, right, size) => { const stops = [left, ...line.map(p => p[0]).filter(u => u < left - 0.01 && u > right + 0.01).reverse(), right]; return stops.slice(1).flatMap((b, i) => { const a = stops[i], n = Math.max(1, Math.round((a - b) / size)); return Array.from({ length: n }, (_, k) => [a + (b - a) * k / n, a + (b - a) * (k + 1) / n]); }); };
  const heightOf = (y, u) => typeof y === 'function' ? y(u) : y;
  /** A band along the front from [out, height] to [out, height]. */
  const strip = (left, right, [o0, y0], [o1, y1], color, { size = 5, tile, way } = {}) => pieces(left, right, size).forEach(([a, b], i) => {
    const corners = [spot(a, o0, heightOf(y0, a)), spot(b, o0, heightOf(y0, b)), spot(b, o1, heightOf(y1, b)), spot(a, o1, heightOf(y1, a))];
    face(corners, tile ? tile(i) : render(a - b, Math.hypot(o1 - o0, heightOf(y1, a) - heightOf(y0, a)), a), color, way ?? outward((a + b) / 2));
  });
  /** A block on the front, with its top, underside and ends. */
  const block = (left, right, o0, o1, y0, y1, color) => {
    strip(left, right, [o1, y0], [o1, y1], color);
    strip(left, right, [o0, y1], [o1, y1], color.map(v => v * 0.9), { way: UPWARD }); strip(left, right, [o0, y0], [o1, y0], color.map(v => v * 0.55), { way: DOWNWARD });
    for (const [u, sign] of [[left, 1], [right, -1]]) { const [p, q] = [hotelFrontAt(u + 0.1, o1), hotelFrontAt(u - 0.1, o1)], bottom = heightOf(y0, u); face([spot(u, o0, bottom), spot(u, o1, bottom), spot(u, o1, heightOf(y1, u)), spot(u, o0, heightOf(y1, u))], render(o1 - o0, heightOf(y1, u) - bottom, u), color.map(v => v * 0.8), [(p[0] - q[0]) * sign, 0, (p[1] - q[1]) * sign]); }
  };
  const column = (p, y0, y1, r = 0.48) => ring(out, p, 14, 0, [[r * 1.3, y0], [r * 1.3, y0 + 0.9], [r, y0 + 1], [r, y1 - 0.6], [r * 1.25, y1 - 0.45], [r * 1.25, y1]], render(3, 6, p[0]), G);
  /** Wall over a segmental arch, and the underside of it back to `o1`. */
  const arched = (left, right, o0, o1, spring, crown, top, color) => {
    const N = 12, y = t => spring + (crown - spring) * (1 - (t * 2 - 1) ** 2);
    for (let k = 0; k < N; k++) {
      const [s, t] = [k / N, (k + 1) / N], [a, b] = [left + (right - left) * s, left + (right - left) * t];
      face([spot(a, o0, y(s)), spot(b, o0, y(t)), spot(b, o0, top), spot(a, o0, top)], render(a - b, top - y(s), k), color, outward(a));
      face([spot(a, o1, y(s)), spot(b, o1, y(t)), spot(b, o0, y(t)), spot(a, o0, y(s))], render(a - b, o0 - o1, k), color.map(v => v * 0.7), DOWNWARD);
    }
  };
  const glassy = (tile, count) => i => part(tile, 4, 1, count === 4 ? 0 : i * count % 4, 0, count, 1), DARK = [1, 1, 1];

  // ---- above, from the arches to the roof
  const ALL = [line.at(-1)[0] - 5.2, low];
  strip(...ALL, [0.35, 476], [0.35, 476.7], W); strip(...ALL, [0, 476], [0.35, 476], W.map(v => v * 0.55), { way: DOWNWARD });
  block(...ALL, 0, 0.5, 476.7, 476.95, G);
  strip(...ALL, [0, 476.95], [0, 479.2], W);
  block(...ALL, 0, 0.3, 479.2, 479.5, G);
  strip(...ALL, [-0.4, 479.5], [-0.4, 483], DARK, { size: 7.4, tile: glassy('hotelGlass', 4) });
  strip(...ALL, [-0.4, 479.5], [0, 479.5], G, { way: UPWARD }); strip(...ALL, [-0.4, 483], [0, 483], D.map(v => v * 0.6), { way: DOWNWARD });
  strip(...ALL, [0, 483], [0, 485], G);
  block(...ALL, 0, 0.55, 485, 485.4, D);
  strip(...ALL, [0, 485.4], [0, 487.7], W);
  block(...ALL, 0, 0.5, 487.7, 488.15, G);
  strip(...ALL, [0.15, 488.15], [0.15, TOP + 0.35], G); strip(...ALL, [0.15, TOP + 0.35], [-0.2, TOP + 0.35], G, { way: UPWARD });
  strip(...ALL, [-0.2, TOP], [-0.2, TOP + 0.35], G, { way: outward(60).map(v => -v) });
  const piers = [];
  for (let u = 152; u > low; u -= 8.65) piers.push(u);
  for (const u of piers) {
    block(u + 0.5, u - 0.5, -0.4, 0.22, 476.95, 487.7, G);
    // Between two of them brackets hang under the ledge, and slim posts part the windows.
    for (let k = 1; k < 5; k++) if (u - k * 1.73 - 0.2 > low) block(u - k * 1.73 + 0.11, u - k * 1.73 - 0.11, 0, 0.16, 483.3, 485, D);
    if (u - 8.65 > low) block(u - 4.325 + 0.3, u - 4.325 - 0.3, -0.4, 0.05, 479.5, 483, G);
  }
  // A thin rail along the edge of the roof.
  for (const y of [TOP + 0.7, TOP + 1.05]) strip(...ALL, [0, y], [0, y + 0.06], D);
  for (const [a] of pieces(...ALL, 2.6)) block(a, a - 0.07, -0.05, 0.02, TOP + 0.3, TOP + 1.1, D);

  // ---- the duct in the corner beside Genting Grand
  for (const [k, y0, y1] of [[0, 477.6, TOP + 0.6], [0.35, 476.2, 477.6]]) block(160.6 + k, 157.9 - k, 0, 1.15 + k, y0, y1, G);
  for (let y = 478.6; y < TOP; y += 1.5) block(160.7, 157.8, 0, 1.24, y, y + 0.12, D);

  // ---- the arcade: columns with arches before a white wall with a row of dark windows
  const wall = -0.9, foot = u => level(u) - 1.2;
  strip(ALL[0], open[0], [wall, foot], [wall, 471.9], W); strip(ALL[0], open[0], [wall, 474.7], [wall, 476], W.map(v => v * 0.85)); block(ALL[0], open[0], wall, wall + 0.12, 471.9, 472.15, G);
  strip(ALL[0], open[0], [wall, 472.15], [wall, 474.7], DARK, { size: 4.2, tile: glassy('hotelGlass', 2) });
  strip(ALL[0], open[0], [wall, 476], [0.35, 476], W.map(v => v * 0.6), { way: DOWNWARD });
  strip(ALL[0], open[0], [wall, u => level(u)], [1, u => level(u)], HOTEL_FLOOR, { way: UPWARD }); strip(ALL[0], open[0], [1, foot], [1, u => level(u)], HOTEL_FLOOR);
  // Dark shop windows below in the middle bay and beside it, and a vent.
  strip(146.2, 139.2, [wall + 0.04, u => level(u) + 0.7], [wall + 0.04, 470.6], DARK, { size: 3.5, tile: glassy('hotelGlass', 2) }); strip(137.6, 131, [wall + 0.04, u => level(u) + 0.9], [wall + 0.04, 470.6], DARK, { size: 3.3, tile: glassy('hotelGlass', 2) });
  block(154.6, 151, wall, wall + 0.05, 469.4, 469.75, D.map(v => v * 0.35));
  const ends = [from, ...columns];
  for (const u of columns) { column(hotelFrontAt(u, 0.15), level(u) - 0.6, 474.6); block(u + 0.55, u - 0.55, -0.35, 0.62, 474.6, 476.7, D); }
  for (let i = 1; i < ends.length; i++) arched(ends[i - 1] - 0.55, ends[i] + 0.55, 0.3, wall, 474.6, 475.75, 476.01, W);
  // Low troughs for hedges between the columns.
  for (const [a, b] of HOTEL_TROUGHS) block(a, b, 0.15, 1.15, foot, u => level(u) + 0.38, HOTEL_FLOOR);

  // ---- the room behind the wide arch and the porch: a coffered ceiling, and doors of rose-brown brick
  const [left, right] = open, ceiling = 475.7;
  strip(left, right, [-deep, u => level(u) - 0.3], [-deep, 471.6], DARK, { size: 8, tile: () => whole('hotelDoors') }); strip(left, right, [-deep, 471.6], [-deep, ceiling], DARK, { size: 5, tile: glassy('hotelGlass', 2) });
  strip(left, right, [-deep, u => level(u)], [1, u => level(u)], HOTEL_FLOOR, { way: UPWARD }); strip(left, right, [1, foot], [1, u => level(u)], HOTEL_FLOOR);
  strip(left, right, [-deep, ceiling], [0.35, ceiling], W.map(v => v * 0.8), { size: 5.6, tile: () => whole('coffer'), way: DOWNWARD });
  strip(left, right, [0.35, ceiling], [0.35, 476.01], W);
  for (const [u, sign] of [[left, -1], [right, 1]]) { const [p, q] = [hotelFrontAt(u + 0.1), hotelFrontAt(u - 0.1)]; face([spot(u, -deep, foot(u)), spot(u, 0.35, foot(u)), spot(u, 0.35, 476), spot(u, -deep, 476)], render(5, 6, u), W.map(v => v * 0.75), [(p[0] - q[0]) * sign, 0, (p[1] - q[1]) * sign]); }
  arched(arch[0] - 0.55, arch[1] + 0.4, 0.36, -0.6, 472.9, 475.6, 476.01, W);

  // ---- the porch: a straight front before the bend, on pairs of columns
  const [l, r] = porch.map(p => { const { x, z } = yardAt(...p); return [x, z]; }), wide = Math.hypot(r[0] - l[0], r[1] - l[1]), d = [(r[0] - l[0]) / wide, (r[1] - l[1]) / wide], n = [-d[1], d[0]], N = [n[0], 0, n[1]], q = (s, o, y) => at(push(push(l, d, s), n, o), y);
  const slab = (s0, s1, o0, o1, y0, y1, color) => {
    for (let k = 0, count = Math.max(1, Math.round((s1 - s0) / 5)); k < count; k++) { const [a, b] = [k, k + 1].map(i => s0 + (s1 - s0) * i / count); face([q(a, o1, y0), q(b, o1, y0), q(b, o1, y1), q(a, o1, y1)], render(b - a, y1 - y0, a), color, N); face([q(a, o0, y1), q(b, o0, y1), q(b, o1, y1), q(a, o1, y1)], render(b - a, o1 - o0, a), color.map(v => v * 0.9), UPWARD); face([q(a, o0, y0), q(b, o0, y0), q(b, o1, y0), q(a, o1, y0)], render(b - a, o1 - o0, a), color.map(v => v * 0.55), DOWNWARD); }
    for (const [s, sign] of [[s0, -1], [s1, 1]]) face([q(s, o0, y0), q(s, o1, y0), q(s, o1, y1), q(s, o0, y1)], render(o1 - o0, y1 - y0, s), color.map(v => v * 0.8), [d[0] * sign, 0, d[1] * sign]);
  };
  const BACK = -4, stand = [0.8, 2.3, 6.4, 11, 15.6, wide - 2.3, wide - 0.8], under = s => roadSurfaceHeightAt(...push(push(l, d, s), n, 1)) + 0.12;
  for (const s of stand) { column(push(push(l, d, s), n, -1), under(s) - 0.6, 473.9, 0.46); slab(s - 0.62, s + 0.62, -1.6, -0.35, 473.9, 474.4, G); }
  for (const s of [0.8, wide - 0.8]) column(push(push(l, d, s), n, -3), under(s) - 0.6, 475, 0.46);
  const STEPS = 10;
  for (let i = 1; i < stand.length; i++) {
    const [a, b] = [stand[i - 1] + 0.62, stand[i] - 0.62], y = t => 474.4 + 1.05 * Math.sqrt(1 - (t * 2 - 1) ** 2);
    if (b - a < 1) { slab(a, b, -1.5, -0.4, 473.9, 475.6, W); continue; }
    for (let k = 0; k < STEPS; k++) { const [s, t] = [k / STEPS, (k + 1) / STEPS], [m0, m1] = [a + (b - a) * s, a + (b - a) * t]; face([q(m0, -0.4, y(s)), q(m1, -0.4, y(t)), q(m1, -0.4, 475.6), q(m0, -0.4, 475.6)], render(m1 - m0, 1, k), W, N); face([q(m0, -1.5, y(s)), q(m1, -1.5, y(t)), q(m1, -0.4, y(t)), q(m0, -0.4, y(s))], render(m1 - m0, 1.1, k), W.map(v => v * 0.65), DOWNWARD); }
  }
  for (const s of stand) slab(s - 0.62, s + 0.62, -1.5, -0.4, 474.4, 475.6, W);
  slab(-0.2, wide + 0.2, BACK, 0.05, 475.6, 476, G); slab(0, wide, BACK, -0.15, 476, 478.3, W); slab(-0.35, wide + 0.35, BACK, 0.2, 478.3, 478.9, G);
  // The name in gold.
  { const long = 11.4, tall = long * 96 / 480; face([q((wide - long) / 2, -0.1, 477.15 - tall / 2), q((wide + long) / 2, -0.1, 477.15 - tall / 2), q((wide + long) / 2, -0.1, 477.15 + tall / 2), q((wide - long) / 2, -0.1, 477.15 + tall / 2)], whole('hotelName'), [1, 1, 1], N); }
  // The gable: white between two thick grey rafters, which hang over it.
  const eave = 478.9, peak = 487.6, half = wide / 2 + 0.35, rise = (peak - eave) / half, THICK = 1.15, over = (s, more = 0) => eave + (half - Math.abs(s - wide / 2)) * rise + more, PIECES = 8;
  for (let k = 0; k < PIECES; k++) {
    const [a, b] = [k, k + 1].map(i => -0.35 + half * 2 * i / PIECES), way = k < PIECES / 2 ? -1 : 1, slope = [d[0] * way * rise, 1, d[1] * way * rise];
    face([q(a, -0.2, eave), q(b, -0.2, eave), q(b, -0.2, over(b)), q(a, -0.2, over(a))], render(b - a, 5, k), W, N);
    face([q(a, 0.25, Math.max(eave, over(a, -THICK))), q(b, 0.25, Math.max(eave, over(b, -THICK))), q(b, 0.25, over(b, 0.25)), q(a, 0.25, over(a, 0.25))], render(b - a, 1.5, k), G, N);
    face([q(a, -0.2, Math.max(eave, over(a, -THICK))), q(b, -0.2, Math.max(eave, over(b, -THICK))), q(b, 0.25, Math.max(eave, over(b, -THICK))), q(a, 0.25, Math.max(eave, over(a, -THICK)))], render(b - a, 0.5, k), D.map(v => v * 0.6), slope.map(v => -v));
    face([q(a, 0.25, over(a, 0.25)), q(b, 0.25, over(b, 0.25)), q(b, BACK - 2, over(b, 0.25)), q(a, BACK - 2, over(a, 0.25))], render(b - a, 5, k), D, slope);
  }

  // ---- large windows with curtains to the right of the porch, behind a fence of upright grey slats
  const [start, end] = [open[1], low];
  strip(start, end, [0, u => Math.min(level(u) - 1.5, 463)], [0, 468.2], W); strip(start, end, [0, 472], [0, 476], W); block(start, end, 0, 0.2, 473.4, 473.7, G);
  strip(start, end, [-0.3, 468.2], [-0.3, 472], DARK, { size: 8.65, tile: glassy('curtains', 4) }); strip(start, end, [-0.3, 468.2], [0, 468.2], G, { way: UPWARD }); strip(start, end, [-0.3, 472], [0, 472], D.map(v => v * 0.6), { way: DOWNWARD });
  for (const u of piers) if (u < start - 1) { block(u + 0.75, u - 0.75, -0.3, 0.12, u2 => level(u2) - 1, 476, W); column(hotelFrontAt(u, 0.45), level(u) - 0.8, 475.2, 0.42); block(u + 0.5, u - 0.5, 0, 1, 475.2, 476.7, D); }
  const fence = [start - 2, 1], y0 = u => level(u) - 0.5, y1 = u => level(u) + 1.75;
  for (let u = fence[0]; u > fence[1]; u -= 0.42) block(u, u - 0.2, 1.02, 1.2, y0, y1, G);
  strip(...fence, [1, y0], [1, y1], D.map(v => v * 0.55), { size: 3 });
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
  if (prism.name === CARPARK_DECK.name) return roofCarpark(prism, context);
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
    const isHotel = prism.name === HOTEL_FRONT.name;
    walls(out, isHotel ? { ...prism, skip: isHotelFront } : prism, kind, { ...context, random, tint, look, top: eaves });
    if (isHotel) { mappedRoof(out, prism, prism.top, linear(look.roof)); hotelFront(out, prism); }
    else if (pitched) hippedRoof(out, prism.loop, eaves, prism.top, 1, 'clay', linear(['#a5563a', '#8f4a36', '#7b5a48'][Math.floor(random() * 3)]));
    else {
      const color = weather(tint, prism.base, prism.top + 40, 1);
      mappedRoof(out, prism, prism.top, linear(look.roof ?? '#c4c6ba'));
      parapet(out, prism.loop, prism.top, STYLES[kind].cornice ? 1.2 : 0.9, prism.plain ? 0 : STYLES[kind].cornice, look.trim ? () => linear(look.trim) : color);
      if (prism.area > 130 && prism.height > 13 && prism.name !== GRAND_DRUM && !prism.plain) rooftop(out, prism, tint, random);
    }
  }
  if (prism.name === HOTEL_MOUTH.name) hotelMouth(out, prism);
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

/**
 * The car park behind the garden. The map has eight storeys here, some below the ground; its roof is the deck that both ways in lead onto, so it lies at their height.
 * `cuts` are the corners that gave way to those roads, in metres of `yardAt`; `slope` is where the deck rises from the one to the other, in metres along the line between them.
 */
export const CARPARK_DECK = {
  name: 'building_148', slope: [8, 68],
  cuts: [
    { gone: [[52.21, 71.75], [44.74, 51.5], [29.56, 56.47], [35.34, 76.71]], come: [[52.9, 74.55], [40, 78.6]] },
    { gone: [[132.78, 119.37], [126.56, 102.91]], come: [[110.5, 131.55], [102.5, 118.75]] },
  ],
};
/** Where a way in meets the deck: the last place of its road, the way it runs, the way to its right, and its width to the left and right of that. */
const deckEnds = ['roofWest', 'roofEast'].map(name => { const s = roadLength(name), { x, z, tx, tz } = resortFrame(name, s); return { p: [x, z], t: [tx, tz], r: [-tz, tx], half: [halfAt(name, s, 1), halfAt(name, s, -1)], y: roadSurfaceHeightAt(x, z) }; });
const deckWay = (() => { const [{ p }, { p: q }] = deckEnds, long = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / long, (q[1] - p[1]) / long]; })();
/** Metres along the line from the western way in to the eastern one. */
const alongDeck = (x, z) => (x - deckEnds[0].p[0]) * deckWay[0] + (z - deckEnds[0].p[1]) * deckWay[1];
/** Height of the roof deck at a place. */
export function deckLevel(x, z) {
  const [from, to] = CARPARK_DECK.slope, [west, east] = deckEnds;
  return west.y + (east.y - west.y) * clamp((alongDeck(x, z) - from) / (to - from), 0, 1);
}
/** Cuts what was added to `out` since triangle `first` into pieces: `parts` makes of the corners of a face, each with its normal, place in the tile and colour behind its place, any number of polygons. */
function recutFaces(out, first, parts) {
  const old = out.indices.splice(first), corner = v => [...out.positions.slice(v * 3, v * 3 + 3), ...out.normals.slice(v * 3, v * 3 + 3), ...out.uvs.slice(v * 2, v * 2 + 2), ...out.colors.slice(v * 3, v * 3 + 3)];
  for (let t = 0; t < old.length; t += 3) for (const polygon of parts([0, 1, 2].map(k => corner(old[t + k])))) {
    const start = out.positions.length / 3;
    for (const p of polygon) { out.positions.push(...p.slice(0, 3)); out.normals.push(...p.slice(3, 6)); out.uvs.push(...p.slice(6, 8)); out.colors.push(...p.slice(8)); }
    for (let i = 2; i < polygon.length; i++) out.indices.push(start, start + i - 1, start + i);
  }
}
/** Removes what stands in upright blocks. */
function carve(out, pieces) {
  const mesh = openPieces(out, pieces);
  for (const key of ['positions', 'normals', 'uvs', 'colors', 'indices']) out[key] = Array.from(mesh[key]);
}
/** A closed block of concrete, or of another tile, between two heights. */
function crate(out, center, d, [long, deep], y0, y1, color, uv = concrete) {
  const n = [-d[1], d[0]], p = (s, t) => push(push(center, d, s * long / 2), n, t * deep / 2), ring = [p(-1, 1), p(1, 1), p(1, -1), p(-1, -1)];
  ring.forEach((a, i) => { const b = ring[(i + 1) % 4]; out.quad([at(a, y0), at(b, y0), at(b, y1), at(a, y1)], uv(i % 2 ? deep : long, y1 - y0), color); });
  out.quad(ring.map(q => at(q, y1)), uv(long, deep), color);
  out.quad([...ring].reverse().map(q => at(q, y0)), uv(long, deep), color);
}

function roofCarpark(prism, context) {
  const out = new Geometry(), random = randomFrom(prism.name), look = lookOf(prism.name), tint = linear(look.tint), { loop, top } = prism, [from, to] = CARPARK_DECK.slope;
  const folds = [from, to].map(d => ([x, , z]) => alongDeck(x, z) - d), away = side => p => -side(p);
  const pieces = polygon => folds.reduce((list, side) => list.flatMap(p => [cut(p, side), cut(p, away(side))].filter(q => q.length > 2)), [polygon]);
  // No ledges or pillars where the deck slopes along a wall, as those would end in the air, nor at the ways in.
  const level = p => deckLevel(...p), bare = ({ a, b }) => Math.abs(level(a) - level(b)) > 0.01 || deckEnds.some(({ p }) => { const q = along(a, b, 0.5); return Math.hypot(q[0] - p[0], q[1] - p[1]) < 2; });
  walls(out, { ...prism, level, bare }, 'carpark', { ...context, random, tint, look });
  // Walls end at the deck.
  recutFaces(out, 0, face => {
    if (face.every(([x, y, z]) => y < deckLevel(x, z) + 0.06)) return [face];
    return pieces(face).map(p => cut(p, ([x, y, z]) => deckLevel(x, z) - y)).filter(p => p.length > 2);
  });

  // All that lies on the deck is made at one height first, then let down onto its slope.
  const first = out.indices.length, color = weather(tint, prism.base, top + 40, 1), SLAB = 12, grey = linear(look.roof), xs = loop.map(p => p[0]), zs = loop.map(p => p[1]), [u0, v0, u1, v1] = whole('roof');
  for (let x = Math.min(...xs); x < Math.max(...xs); x += SLAB) for (let z = Math.min(...zs); z < Math.max(...zs); z += SLAB) for (const triangle of prism.roof) {
    const slab = [p => p[0] - x, p => x + SLAB - p[0], p => p[1] - z, p => z + SLAB - p[1]].reduce((p, side) => p.length > 2 ? cut(p, side) : [], triangle.map(p => p.slice(0, 2)));
    if (slab.length < 3) continue;
    // Turned from slab to slab, or its stains would stand in rows.
    const start = out.positions.length / 3, turn = [Math.sin(x * 3 + z) > 0, Math.sin(x + z * 5) > 0], share = (v, flip) => flip ? 1 - v / SLAB : v / SLAB;
    for (const p of slab) { out.positions.push(p[0], top, p[1]); out.normals.push(0, 1, 0); out.uvs.push(u0 + share(p[0] - x, turn[0]) * (u1 - u0), v0 + share(p[1] - z, turn[1]) * (v1 - v0)); out.colors.push(...grey); }
    for (let i = 2; i < slab.length; i++) out.indices.push(start, start + i - 1, start + i);
  }
  parapet(out, loop, top, 0.9, 0, color);
  const POST = 0.5, GAP = 0.25;
  carve(out, deckEnds.map(({ p, t, r, half }) => ({ corners: [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([s, h]) => push(push(p, t, s * 1.2), r, h * (half[(h + 1) / 2] + GAP))), low: top + 0.02, high: top + 3 })));
  for (const { p, t, r, half } of deckEnds) {
    // A post closes the upstand on either side, and a grooved strip in black and white covers the joint with the road.
    for (const h of [-1, 1]) crate(out, push(p, r, h * (half[(h + 1) / 2] + GAP + POST / 2)), r, [POST, 0.6], top - 0.3, top + 1.15, color);
    const wide = half[0] + half[1] + GAP * 2, count = Math.round(wide / 0.55);
    for (let i = 0; i < count; i++) {
      const [a, b] = [i, i + 1].map(k => push(p, r, -half[0] - GAP + wide * k / count)), corners = [[a, -0.3], [b, -0.3], [b, 0.35], [a, 0.35]].map(([q, s]) => at(push(q, t, s), top + 0.03));
      out.quad(corners, concrete(0.6, 0.6), linear(i % 2 ? '#34363a' : '#e9e8e0'));
      out.quad([[a, 0], [b, 0], [b, 0.03], [a, 0.03]].map(([q, y]) => at(push(q, t, -0.3), top + y)), concrete(0.6, 0.1), linear(i % 2 ? '#34363a' : '#e9e8e0'));
    }
  }
  parkedCars(out, prism, random);
  recutFaces(out, first, face => pieces(face).map(p => p.map(([x, y, z, ...rest]) => [x, y + deckLevel(x, z) - top, z, ...rest])));
  return out.data(prism.name);
}

const CAR_COLORS = ['#e8e9e8', '#c9ccce', '#e8e9e8', '#a9adb0', '#2a2d30', '#3b4046', '#a02a28', '#7d8388', '#5c1f22', '#30465c'];
/** Bays, cars and stair huts on the top deck. */
function parkedCars(out, prism, random) {
  const { loop, top } = prism, main = edgesOf(loop).reduce((a, b) => b.length > a.length ? b : a), { a: origin, d } = main, n = [-main.n[0], -main.n[1]], place = (s, t) => push(push(origin, d, s), n, t);
  const free = (p, r) => Array.from({ length: 8 }, (_, i) => polar(...p, r, i * Math.PI / 4)).every(q => inside(q, loop)) && deckEnds.every(({ p: end, t, r }) => { const s = (p[0] - end[0]) * t[0] + (p[1] - end[1]) * t[1], o = (p[0] - end[0]) * r[0] + (p[1] - end[1]) * r[1]; return s > 26 || Math.abs(o) > 8; }), huts = [], line = linear('#dcdcd4');
  for (const [s, t] of [[-20, 24], [32, 12], [55, 45], [12, 60], [-35, 50]]) {
    const p = place(s, t);
    // Huts stand where the deck is level.
    if (!free(p, 7) || Array.from({ length: 8 }, (_, i) => polar(...p, 5, i * Math.PI / 4)).some(q => Math.abs(deckLevel(...q) - deckLevel(...p)) > 0.01)) continue;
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

/**
 * Where the road under the hotels begins, in the block of Genting Grand beside Highlands Hotel. It is parking behind there, so it is a mouth with a dark closed end.
 * `front` is where the road meets the wall and `end` the end of the room, in metres along `passage`; `beside` is the room between its asphalt and the walls.
 */
export const HOTEL_MOUTH = { name: 'building_3be171ad-eda3-477c-8eca-b9b270a80236_part_2', front: 14.5, end: 22.6, beside: 0.65, high: 3.5 };
function hotelMouth(out, prism) {
  const { front, end, beside, high } = HOTEL_MOUTH, f = resortFrame('passage', front), t = [f.tx, f.tz], r = [-f.tz, f.tx], start = [f.x, f.z], half = halfAt('passage', front) + beside, place = (s, o) => push(push(start, t, s), r, o);
  const { a, d, n } = edgesOf(prism.loop).reduce((best, edge) => { const away = ({ a, d, n, length }) => Math.abs((start[0] - a[0]) * n[0] + (start[1] - a[1]) * n[1]) + (Math.abs((start[0] - a[0]) * d[0] + (start[1] - a[1]) * d[1] - length / 2) > length / 2 ? 1e3 : 0); return away(edge) < away(best) ? edge : best; });
  /** Metres along the road to the wall, `o` metres beside its middle. */
  const wall = o => { const p = place(0, o); return -((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]) / (t[0] * n[0] + t[1] * n[1]); };
  const floor = Math.max(...[0, end - front].flatMap(s => [-half, half].map(o => roadSurfaceHeightAt(...place(s, o))))), roof = floor + high, deep = end - front;
  carve(out, [{ corners: [place(-2, -half), place(-2, half), place(0.8, half), place(0.8, -half)], low: floor - 1.5, high: roof }]);

  // Daylight fades over the first metres.
  const light = color => ([x, , z]) => { const s = (x - start[0]) * t[0] + (z - start[1]) * t[1]; return color.map(v => v * (0.05 + 0.8 * Math.exp(-Math.max(0, s) / 2.6))); };
  const PALE = light(linear('#d9d7cc')), BAND = light(linear('#5d6f6a')), GREY = light(linear('#a7a59b')), STEPS = 6, OLD = linear('#d3d1c6'), WHITE = linear('#f1efe6');
  const y = (s, o) => roadSurfaceHeightAt(...place(s, o)) - 0.05, spot = (s, o, up) => at(place(s, o), up);
  for (const h of [-1, 1]) {
    const from = wall(h * half), side = k => from + (deep - from) * k / STEPS;
    for (let k = 0; k < STEPS; k++) for (const [low, up, color] of [[floor - 1.5, floor + 1.05, BAND], [floor + 1.05, roof, PALE]]) {
      const s = [side(k), side(k + 1)], face = [spot(s[0], h * half, low), spot(s[1], h * half, low), spot(s[1], h * half, up), spot(s[0], h * half, up)];
      out.quad(h > 0 ? face.map((_, i) => face[(5 - i) % 4]) : face, concrete(s[1] - s[0], up - low, 0.2 + k * 1.3), color);
    }
  }
  const s0 = [wall(-half), wall(half)], row = k => [-half, 0, half].map((o, i) => { const from = [s0[0], (s0[0] + s0[1]) / 2, s0[1]][i]; return [from + (deep - from) * k / STEPS, o]; });
  for (let k = 0; k < STEPS; k++) for (let i = 0; i < 2; i++) {
    const [p, q] = [row(k), row(k + 1)], face = [p[i], p[i + 1], q[i + 1], q[i]], uv = paving(half, deep / STEPS, 0.2 + k % 3);
    out.quad(face.map(([s, o]) => spot(s, o, y(s, o))), uv, GREY);
    out.quad([...face].reverse().map(([s, o]) => spot(s, o, roof)), uv, PALE);
  }
  // The end is a closed shutter of grey slats between two piers.
  const SHUTTER = linear('#8d9393').map(v => v * 0.09), PIER = linear('#d9d7cc').map(v => v * 0.09), pier = half - 1;
  for (const [o0, o1, uv, color] of [[-half, -pier, concrete(1, high), PIER], [-pier, 0, whole('zinc'), SHUTTER], [0, pier, whole('zinc'), SHUTTER], [pier, half, concrete(1, high), PIER]]) out.quad([spot(deep, o0, floor - 1.5), spot(deep, o1, floor - 1.5), spot(deep, o1, roof), spot(deep, o0, roof)], uv, color);
  // Beams across the ceiling.
  for (const s of [2.4, 5.2]) crate(out, place(s, 0), r, [half * 2, 0.4], roof - 0.3, roof, PALE);

  // Round the opening a frame of concrete with a white band above it, and left of it the grey slat gates of the rest of the front.
  const JAMB = 0.5, OUT = 0.3, REACH = 0.55, onWall = (o, more) => push(place(wall(o), o), n, more), [left, right] = [-half, half].map(o => { const p = onWall(o, 0); return (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]; }).sort((p, q) => p - q), at1 = (m, more) => push(push(a, d, m), n, more), { length } = edgesOf(prism.loop).find(e => e.a === a);
  // Pillars of the front end on the band.
  carve(out, [{ corners: [at1(left - JAMB, 0.03), at1(right + JAMB, 0.03), at1(right + JAMB, 2), at1(left - JAMB, 2)], low: floor - 1.5, high: roof + 0.7 }]);
  // Concrete behind the wall shows no light through the joints of what was cut.
  for (const [m0, m1, low] of [[0, left, floor - 1.5], [right, length, floor - 1.5], [left, right, roof]]) out.quad([at(at1(m0, -0.06), low), at(at1(m1, -0.06), low), at(at1(m1, -0.06), floor + 18), at(at1(m0, -0.06), floor + 18)], concrete(m1 - m0, 14), OLD);
  for (const m of [left - JAMB / 2, right + JAMB / 2]) crate(out, at1(m, OUT / 2 - 0.05), d, [JAMB, OUT + 0.1], floor - 1.5, roof, OLD);
  crate(out, at1((left + right) / 2, REACH / 2 - 0.05), d, [right - left + JAMB * 2, REACH + 0.1], roof, roof + 0.75, WHITE);
  const gates = [[0.3, left - JAMB - 0.1], [right + JAMB + 0.1, length - 0.3]].reduce((p, q) => q[1] - q[0] > p[1] - p[0] ? q : p), count = Math.max(1, Math.round((gates[1] - gates[0]) / 2.7)), step = (gates[1] - gates[0]) / count, STEEL = linear('#a09f9c');
  for (let i = 0; i < count; i++) {
    const m = gates[0] + step * (i + 0.5);
    crate(out, at1(m, 0.08), d, [step - 0.14, 0.12], floor + 0.08, floor + 2.9, STEEL, (long, tall) => part('zinc', 28, 2, 0, 0, clamp(Math.round(long * 8), 1, 28), tall > 1 ? 2 : 1));
    crate(out, at1(gates[0] + step * i, 0.1), d, [0.12, 0.2], floor - 1, floor + 3.05, WHITE);
  }
  crate(out, at1(gates[1], 0.1), d, [0.12, 0.2], floor - 1, floor + 3.05, WHITE);
  crate(out, at1((gates[0] + gates[1]) / 2, 0.1), d, [gates[1] - gates[0], 0.22], floor + 3.05, floor + 3.3, WHITE);

  // Above it all a glazed terrace: a white slab, tall panes with curtains between slim dark posts, a rail, and a flat dark roof that hangs over.
  const OUTER = 1.6, y0 = roof + 1.45, [m0, m1] = [0.4, length - 0.4], count1 = Math.max(1, Math.round((m1 - m0) / 6)), FRAME = linear('#2b2c2c'), long1 = (m1 - m0) / count1;
  crate(out, at1((m0 + m1) / 2, OUTER / 2), d, [m1 - m0, OUTER], y0, y0 + 0.45, WHITE);
  for (let i = 0; i < count1; i++) {
    const [p, q] = [i, i + 1].map(k => at1(m0 + long1 * k, OUTER - 0.12));
    out.quad([at(p, y0 + 0.45), at(q, y0 + 0.45), at(q, y0 + 3.1), at(p, y0 + 3.1)], whole('curtains'), [0.85, 0.85, 0.83]);
  }
  for (let i = 0; i <= count1; i++) crate(out, at1(clamp(m0 + long1 * i, m0 + 0.06, m1 - 0.06), OUTER - 0.1), d, [0.12, 0.14], y0 + 0.45, y0 + 3.1, FRAME);
  for (const m of [m0 + 0.03, m1 - 0.03]) crate(out, at1(m, OUTER / 2 - 0.1), d, [0.06, OUTER - 0.2], y0 + 0.45, y0 + 3.1, linear('#39444a'));
  for (const y of [0.95, 1.5]) crate(out, at1((m0 + m1) / 2, OUTER - 0.03), d, [m1 - m0, 0.05], y0 + y, y0 + y + 0.05, STEEL);
  crate(out, at1((m0 + m1) / 2, OUTER / 2 + 0.2), d, [m1 - m0 + 0.4, OUTER + 0.4], y0 + 3.1, y0 + 3.3, FRAME);
}

/**
 * The round landing pad beside the car park, after photos of it and the picture from the air: a closed white drum, and a wide deck of concrete whose edge hangs over the way up.
 * From the air it stands 6 m farther west, because its deck is that high; the middle here leaves the room between drum and road that the photos show.
 * `radius` is the deck with half of its steel rim, which ends a metre farther out; `deck` is its concrete and `drum` the wall below.
 */
export const HELIPAD = { center: [835.5, -1623], radius: 21, deck: 20, drum: 15 };
/** The ramp down from it: the way it runs, half its width, and where it starts and ends, in metres from the middle of the pad. */
export const HELIPAD_RAMP = { way: [0.2, 0.9798], half: 2.1, from: 17, to: 41.4, apron: 2.2 };
/** The guardhouse beside the foot of the ramp. */
export const HELIPAD_HOUSE = { center: [848.9, -1593.4], long: 5, deep: 3.8 };
/** The footway between the way up and the drum, in metres along that road; it begins behind the kerb, that many metres outside the asphalt. */
export const HELIPAD_FOOTWAY = { from: 100, to: 145, kerb: 0.35, wide: 2.4 };
/** Sides of everything round, four to each upright joint of the wall; thickness of the deck, and metres from there to the end of the rim. */
const PAD_SIDES = 60, PAD_SLAB = 0.55, PAD_RIM = 2;
/** Brackets below the deck: how far apart, how far they reach, and how deep they are at the wall. The way up is seen from below the two with stripes. */
const PAD_BRACKETS = { first: 176, turn: 18, count: 20, reach: 3.7, deep: 1.5, tip: 0.15, thick: 0.34, striped: [0, 1] };
/** Boards of chevrons on the wall, which point up the road: degrees at which they start, and how many arrows. */
const PAD_BOARDS = [[-147, 11], [173, 7]], CHEVRON = { step: 0.85, high: 1, point: 0.42 };
const AMBER = linear('#f7b22c'), BLACK = linear('#232427'), RADIAN = Math.PI / 180;
/** Plain painted concrete, stained by rain, from the part of a tile that has no windows: pixels from its top left, 32 to the metre. */
const plaster = (x, y, wide, high) => part('gable', 480, 480, x, y, Math.min(201 - x, wide), Math.min(480 - y, high));
/** Grey concrete with joints, for something `long` and `high` metres in size. */
const concrete = (long, high, from = 0.2) => part('blank', 15, 15, from, from, Math.min(14.6, Math.max(0.3, long)), Math.min(14.6, Math.max(0.3, high)));
/** The same for what lies flat: a part without streaks of rain. */
const paving = (long, wide, from = 0.2) => part('blank', 15, 15, from, 5.45, Math.min(3.5, Math.max(0.3, long)), Math.min(1.95, wide));
/** Galvanized steel. */
const steelwork = () => part('zinc', 14, 2, 2, 0, 1, 1);

/** Height of the deck's underside: it clears the hill, and every road below keeps its height. */
function padUnder(ground) {
  const { center, deck, drum } = HELIPAD, { reach, deep } = PAD_BRACKETS;
  let under = -Infinity;
  for (let r = drum; r < deck + PAD_RIM + 0.5; r += 0.5) for (let i = 0; i < 180; i++) {
    const p = polar(...center, r, i * 2 * RADIAN);
    if (r < deck + 0.5) under = Math.max(under, ground(p) + 0.15);
    if (outsideSideRoads(...p) < 0.5) under = Math.max(under, roadSurfaceHeightAt(...p) + 4.9 + deep * clamp(1 - (r - 0.5 - drum) / reach, 0, 1));
  }
  return under;
}
/** Makes the faces added since `first` look round instead of flat. */
function rounded(out, [x, z], first) {
  for (let i = first; i < out.positions.length; i += 3) {
    const dx = out.positions[i] - x, dz = out.positions[i + 2] - z, long = Math.hypot(dx, dz);
    out.normals[i] = dx / long; out.normals[i + 1] = 0; out.normals[i + 2] = dz / long;
  }
}
function helipad(name, ground) {
  const out = new Geometry(), { center, deck, drum } = HELIPAD, under = padUnder(ground), top = under + PAD_SLAB, end = deck + PAD_RIM, STEEL = linear('#94a097'), WHITE = linear('#fbfaf4'), PALE = linear('#f4f2ea'), RUST = linear('#7d6752');
  /** An angle at a side of the drum. Sides run with the clock from above, so seen from outside the next one lies to the right. */
  const sideAt = i => -i / PAD_SIDES * Math.PI * 2, stain = (x, z, scale = 1) => 0.5 + 0.5 * Math.sin(x * 0.65 * scale) * Math.cos(z * 0.5 * scale);

  // The deck: a dark outer ring and a lighter middle, in panels of concrete.
  const slab = part('blank', 4, 4, 0, 0, 1, 1);
  ring(out, center, PAD_SIDES, 0, [[deck, top], [16.5, top], [13.2, top], [9, top], [4.5, top], [0.05, top]], slab, ([x, , z]) => Math.hypot(x - center[0], z - center[1]) > 13.3 ? mix(linear('#8a8178'), linear('#6a625b'), stain(x, z)) : mix(linear('#c3c1b8'), linear('#a3a299'), stain(x + 1.5, z)));

  // The wall. Rain runs down it, and at its foot moss and mud reach up.
  const rows = [-1.5, 0, 0.45, 2.2], firstWall = out.positions.length;
  for (let i = 0; i < PAD_SIDES; i++) {
    const [p, q] = [sideAt(i), sideAt(i + 1)].map(a => polar(...center, drum, a)), feet = [ground(p), ground(q)], high = (k, side) => k === rows.length ? under : Math.min(under, feet[side] + rows[k]);
    for (let k = 0; k < rows.length; k++) {
      const uv = plaster(i % 4 * 50.25, (under - Math.max(high(k + 1, 0), high(k + 1, 1))) * 32, 50.25, (high(k + 1, 0) - high(k, 0)) * 32);
      out.quad([at(p, high(k, 0)), at(q, high(k, 1)), at(q, high(k + 1, 1)), at(p, high(k + 1, 0))], uv, ([x, y, z]) => {
        const up = y - ground([x, z]), dirt = clamp(1 - up / (0.6 + 1.4 * stain(x, z, 3)), 0, 1);
        return mix(WHITE, linear('#6f7263'), dirt * 0.75);
      });
    }
  }
  rounded(out, center, firstWall);
  // Joints and stains run on from piece to piece: how far down its tile a corner lies follows from its height alone.
  for (let i = firstWall / 3; i < out.positions.length / 3; i++) out.uvs[i * 2 + 1] = plaster(0, (under - out.positions[i * 3 + 1]) * 32, 1, 1)[1];

  // The smooth underside, and the edge of the deck above it.
  for (let i = 0; i < PAD_SIDES; i++) for (const [r0, r1] of [[drum - 0.1, 17.5], [17.5, deck]]) {
    const [a, b] = [sideAt(i), sideAt(i + 1)], p = (r, angle) => at(polar(...center, r, angle), under);
    out.quad([p(r0, a), p(r0, b), p(r1, b), p(r1, a)], plaster(i % 4 * 50.25, 250 + (r0 > 17 ? 80 : 0), 50.25, 78), ([x, , z]) => mix(PALE, linear('#a59a87'), clamp((Math.hypot(x - center[0], z - center[1]) - 17.4) / 2.6, 0, 1) * 0.55 * stain(x, z, 2.3)));
  }
  const firstEdge = out.positions.length;
  for (let i = 0; i < PAD_SIDES; i++) { const [p, q] = [sideAt(i), sideAt(i + 1)].map(a => polar(...center, deck, a)); out.quad([at(p, under), at(q, under), at(q, top), at(p, top)], plaster(i % 4 * 50.25, 2, 50.25, 18), ([x, y, z]) => mix(linear('#c4bca9'), RUST, (y > top - 0.1 ? 0.35 : 0.1) + 0.45 * stain(x, z, 2.9))); }
  rounded(out, center, firstEdge);
  // A pipe hangs along it.
  const PIPE = 0.075, pipeAt = [deck - 0.22, under - 0.11];
  ring(out, center, PAD_SIDES, 0, Array.from({ length: 7 }, (_, k) => [pipeAt[0] + Math.sin(k / 6 * Math.PI * 2) * PIPE, pipeAt[1] - Math.cos(k / 6 * Math.PI * 2) * PIPE]), steelwork(), linear('#a89f7c'));

  // Brackets of concrete between wall and deck.
  const { first, turn, count, reach, deep, tip, thick, striped } = PAD_BRACKETS, root = drum - 0.05, bottom = r => under - tip - (deep - tip) * (1 - (r - root) / (drum + reach - root));
  for (let i = 0; i < count; i++) {
    const angle = (first - i * turn) * RADIAN, d = [Math.cos(angle), Math.sin(angle)], n = [-d[1], d[0]], far = drum + reach, p = (r, s, y) => at(push(push(center, d, r), n, s * thick / 2), y);
    if (ground(push(center, d, drum)) > under - deep - 0.2) continue;
    // Stripes slant across its sides and go straight across below.
    const parts = striped.includes(i) ? 9 : 1, SLANT = parts > 1 ? 0.45 : 0, r = t => root + (far - root) * clamp(t, 0, 1);
    for (let k = 0; k < parts; k++) {
      const a = r(k / parts), b = r((k + 1) / parts), c = r((k + 1) / parts + (k + 1 < parts ? SLANT / reach : 0)), e = r(k / parts + (k ? SLANT / reach : 0)), color = parts > 1 ? k % 2 ? AMBER : BLACK : ([x, y]) => mix(PALE, RUST, 0.12 + (y < under - 0.3 ? 0.18 : 0) + 0.1 * Math.sin(x)), uv = plaster(4 + k * 18, 130, (b - a) * 32, 48);
      out.quad([p(a, 1, bottom(a)), p(b, 1, bottom(b)), p(c, 1, under), p(e, 1, under)], uv, color);
      out.quad([p(b, -1, bottom(b)), p(a, -1, bottom(a)), p(e, -1, under), p(c, -1, under)], uv, color);
      out.quad([p(a, -1, bottom(a)), p(b, -1, bottom(b)), p(b, 1, bottom(b)), p(a, 1, bottom(a))], uv, color);
    }
    out.quad([p(far, 1, under - tip), p(far, 1, under), p(far, -1, under), p(far, -1, under - tip)].reverse(), plaster(4, 130, 11, 5), PALE);
  }

  // Boards of chevrons at eye level, painted on the wall. `along` runs to the right, up the road.
  for (const [start, arrows] of PAD_BOARDS) {
    const { step, high, point } = CHEVRON, long = arrows * step, angle = along => start * RADIAN - along / drum, end = polar(...center, drum, angle(long)), foot = Math.max(ground(end), roadSurfaceHeightAt(...end)) + 0.42;
    const p = (along, up) => { const a = clamp(along, 0, long); return at(polar(...center, drum + 0.045, angle(a)), foot + up); };
    for (let k = -1; k < arrows * 2; k++) for (const half of [0, 1]) {
      const a = k * step / 2, b = a + step / 2, y0 = half * high / 2, y1 = y0 + high / 2, [low, up] = half ? [point, 0] : [0, point];
      if (b + point <= 0) continue;
      out.quad([p(a + low, y0), p(b + low, y0), p(b + up, y1), p(a + up, y1)], plaster((k + 1) % 8 * 14, 170 - half * 16, 13, 16), k % 2 ? AMBER : BLACK);
    }
  }

  // Beyond the concrete a rim of steel: brackets, rails round them, and a mesh between, open to the sky.
  const BEAMS = 72, metal = steelwork(), RISE = 0.12;
  const level = r => top - 0.02 + RISE * (r - deck) / PAD_RIM;
  for (let i = 0; i < BEAMS; i++) {
    const angle = i / BEAMS * Math.PI * 2, d = [Math.cos(angle), Math.sin(angle)], n = [-d[1], d[0]], p = (r, s, y) => at(push(push(center, d, r), n, s * 0.07), y), low = [top - 0.42, level(end) - 0.16];
    // On the ramp there is none.
    if (onRamp(polar(...center, end, angle), 0.3)) continue;
    out.quad([p(deck, 1, level(deck)), p(end, 1, level(end)), p(end, -1, level(end)), p(deck, -1, level(deck))], metal, STEEL);
    out.quad([p(deck, -1, low[0]), p(end, -1, low[1]), p(end, 1, low[1]), p(deck, 1, low[0])], metal, STEEL);
    out.quad([p(end, 1, low[1]), p(deck, 1, low[0]), p(deck, 1, level(deck)), p(end, 1, level(end))].reverse(), metal, STEEL);
    out.quad([p(deck, -1, low[0]), p(end, -1, low[1]), p(end, -1, level(end)), p(deck, -1, level(deck))].reverse(), metal, STEEL);
    out.quad([p(end, -1, low[1]), p(end, -1, level(end)), p(end, 1, level(end)), p(end, 1, low[1])], metal, STEEL);
  }
  /** A thin flat bar, seen from both sides. */
  const wire = (a, b, c, d) => { out.quad([a, b, c, d], metal, STEEL); out.quad([d, c, b, a], metal, STEEL); };
  for (let i = 0; i < BEAMS * 2; i++) {
    const [a, b] = [i, i + 1].map(k => k / BEAMS * Math.PI);
    if ([a, b].some(angle => onRamp(polar(...center, end, angle), 0.1))) continue;
    for (const r of [deck + 0.4, deck + 0.8, deck + 1.2, deck + 1.6]) wire(...[[r, a], [r + 0.035, a], [r + 0.035, b], [r, b]].map(([long, angle]) => at(polar(...center, long, angle), level(long) - 0.03)));
    if (i % 2) wire(...[[deck, a], [end, a], [end, a + 0.0016], [deck, a + 0.0018]].map(([long, angle]) => at(polar(...center, long, angle), level(long) - 0.03)));
    const [p, q] = [a, b].map(angle => polar(...center, end, angle)), [m, o] = [a, b].map(angle => polar(...center, end - 0.09, angle)), y = level(end), low = y - 0.16;
    out.quad([at(q, low), at(p, low), at(p, y), at(q, y)], metal, STEEL);
    out.quad([at(m, low), at(o, low), at(o, y), at(m, y)], metal, STEEL);
    out.quad([at(p, y), at(m, y), at(o, y), at(q, y)], metal, STEEL);
    out.quad([at(m, low), at(p, low), at(q, low), at(o, low)], metal, STEEL);
  }

  // On the side away from the road a pier with a small landing, and pipes down the wall beside it.
  {
    const angle = -92 * RADIAN, d = [Math.cos(angle), Math.sin(angle)], n = [-d[1], d[0]], p = (r, s, y) => at(push(push(center, d, r), n, s), y), floor = under - 1.5, foot = ground(push(center, d, 16.4)) - 1.2;
    const block = (r0, r1, s, y0, y1, tile, color) => {
      out.quad([p(r1, s, y0), p(r1, -s, y0), p(r1, -s, y1), p(r1, s, y1)], tile, color);
      for (const h of [-1, 1]) { const side = [p(r0, h * s, y0), p(r1, h * s, y0), p(r1, h * s, y1), p(r0, h * s, y1)]; out.quad(h < 0 ? side.map((_, i) => side[(5 - i) % 4]) : side, tile, color); }
      out.quad([p(r0, s, y1), p(r1, s, y1), p(r1, -s, y1), p(r0, -s, y1)], tile, color);
      out.quad([p(r0, -s, y0), p(r1, -s, y0), p(r1, s, y0), p(r0, s, y0)], tile, color);
    };
    block(drum - 0.2, 16.4, 1.1, foot, floor - 0.2, plaster(6, 100, 70, 120), weather(WHITE, foot + 1.2, under, 2));
    block(drum - 0.2, 16.9, 1.5, floor - 0.2, floor, concrete(3, 0.3), linear('#b8a98e'));
    // Its railing: posts and three rails along the front and both ends.
    const DARK = STEEL.map(v => v * 0.4), spot = (r, a) => push(push(center, d, r), n, a);
    for (const a of [-1.45, -0.87, -0.29, 0.29, 0.87, 1.45]) box(out, spot(16.84, a), d, [0.05, 0.05, 1.05], floor, 'zinc', DARK, 'zinc');
    for (const y of [0.35, 0.7, 1.03]) {
      box(out, spot(16.84, 0), n, [2.95, 0.04, 0.04], floor + y, 'zinc', DARK, 'zinc');
      for (const a of [-1.45, 1.45]) box(out, spot(15.95, a), d, [1.75, 0.04, 0.04], floor + y, 'zinc', DARK, 'zinc');
    }
    for (const [a, color] of [[-100, '#6b4338'], [-101.5, '#a59f7d'], [-98.6, '#8f8b76']]) { const q = polar(...center, drum + 0.13, a * RADIAN); ring(out, q, 8, 0, [[0.09, ground(q) - 0.3], [0.09, under]], metal, linear(color)); }
  }

  helipadFootway(out, ground);
  for (const [r, wide] of [[13.2, 0.45], [7, 0.3]]) ring(out, center, PAD_SIDES, 0, [[r, top + 0.05], [r - wide, top + 0.05]], 'white', linear('#dcdbd2'));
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
/** Whether a place lies on the ramp, with `more` metres beside it. */
function onRamp([x, z], more) {
  const { center } = HELIPAD, { way, half } = HELIPAD_RAMP, dx = x - center[0], dz = z - center[1];
  return dx * way[0] + dz * way[1] > 0 && Math.abs(dz * way[0] - dx * way[1]) < half + more;
}

/** Concrete on the left of the way up, from its kerb to the drum, or as wide as a footway where that is far. */
function helipadFootway(out, ground) {
  const { center, drum } = HELIPAD, { from, to, kerb, wide } = HELIPAD_FOOTWAY, STEP = 1.2, count = Math.ceil((to - from) / STEP), HIGH = 0.12;
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const s = from + (to - from) * i / count, { x, z, rx, rz } = resortFrame('up', s), n = [rx, rz], edge = halfAt('up', s, 1), p = push([x, z], n, edge + kerb), y = roadSurfaceHeightAt(...push([x, z], n, edge - 0.05)) + HIGH;
    let across = wide;
    for (let t = 0; t < wide; t += 0.02) if (Math.hypot(...push(p, n, t).map((v, k) => v - center[k])) < drum - 0.05) { across = t; break; }
    // Where the hill rises behind it, it ends there.
    while (across > 1.5 && ground(push(p, n, across)) > y) across -= 0.1;
    return { y, p, q: push(p, n, across), across };
  });
  const color = ([x, y, z]) => mix(linear('#a8a498'), linear('#6e6b5c'), 0.5 + 0.5 * Math.sin(x * 1.1 + y) * Math.cos(z * 0.9));
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i], uv = paving(1.2, a.across, 0.1 + i % 3 * 1.2), deep = 0.35, back = r => Math.min(r.y - 0.1, ground(r.q) - 0.4);
    out.quad([at(a.p, a.y), at(b.p, b.y), at(b.q, b.y + 0.02), at(a.q, a.y + 0.02)], uv, color);
    out.quad([at(a.p, a.y - deep), at(b.p, b.y - deep), at(b.p, b.y), at(a.p, a.y)], concrete(1.2, deep), color);
    out.quad([at(b.q, back(b)), at(a.q, back(a)), at(a.q, a.y + 0.02), at(b.q, b.y + 0.02)], concrete(1.2, 0.6), color);
  }
  for (const [r, first] of [[rows[0], true], [rows.at(-1), false]]) {
    const face = [at(r.p, r.y - 0.5), at(r.q, r.y - 0.5), at(r.q, r.y + 0.02), at(r.p, r.y)];
    out.quad(first ? face.map((_, k) => face[(5 - k) % 4]) : face, concrete(r.across, 0.5), color);
  }
}

/** A narrow slab between two white parapets, from the deck down to the ground, with a gate across it. */
function helipadRamp(out, top, ground) {
  const { center, deck } = HELIPAD, { way, half, from, to, apron } = HELIPAD_RAMP, side = [-way[1], way[0]], THICK = 0.24, WALL = 1, GATE = 30, inner = half - THICK, SPLIT = 4, STEP = 1.1, end = to + apron, brow = deck + 0.6;
  const place = (s, a) => push(push(center, way, s), side, a), across = i => -half + half * 2 * i / SPLIT;
  // Each line along it falls evenly from the deck to the ground at its end, but nowhere into the hill.
  const lines = Array.from({ length: SPLIT + 1 }, (_, i) => {
    const land = s => s > end - 0.1 ? ground(place(end, across(i))) + 0.03 : Math.max(...[-0.5, 0, 0.5].map(a => ground(place(s, clamp(across(i) + a, -half, half))))) + 0.04, foot = land(end);
    return s => { let y = top + 0.02 + (foot - top) * clamp((s - brow) / (end - brow), 0, 1); if (s > brow) for (let t = end; t > s - 0.01; t -= 0.25) y = Math.max(y, land(t)); return Math.min(y, top + 0.02); };
  });
  const level = (s, h) => lines[h < 0 ? 0 : SPLIT](s), PAVING = linear('#8b9c98'), STONE = linear('#8d897c');
  const white = ([x, y, z]) => mix(linear('#f7f5ee'), linear('#7a7c6c'), clamp(1 - (y - ground([x, z])) / 0.7, 0, 1) * 0.6);
  // Faces turn to the side they are said to look to. The size of a face decides how much of its tile it shows.
  const face = (corners, [nx, ny, nz], color, tile = 'plaster') => {
    const [a, b, , d] = corners, u = b.map((v, i) => v - a[i]), v = d.map((w, i) => w - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...u), high = Math.hypot(...v);
    out.quad(n[0] * nx + n[1] * ny + n[2] * nz < 0 ? corners.map((_, k) => corners[(5 - k) % 4]) : corners, tile === 'plaster' ? plaster(4, 100, long * 32, high * 32) : tile === 'paving' ? paving(long, high) : concrete(long, high), color);
  };
  const spans = Math.ceil((to - brow) / STEP), stops = [from, deck, ...Array.from({ length: spans }, (_, i) => brow + (to - brow) * i / spans), to, to + apron / 2, end];
  for (let k = 1; k < stops.length; k++) {
    const [s, t] = [stops[k - 1], stops[k]];
    for (let i = 0; i < SPLIT; i++) face([[s, i], [t, i], [t, i + 1], [s, i + 1]].map(([q, j]) => at(place(q, across(j)), lines[j](q))), [0, 1, 0], PAVING, 'paving');
    if (s < deck) continue;
    for (const h of [-1, 1]) {
      const near = h * inner, far = h * half, out3 = [side[0] * h, 0, side[1] * h], low = q => Math.min(ground(place(q, far)), level(q, h)) - 0.5, up = q => level(q, h) + WALL;
      // Past the walls the paving has a bare edge.
      if (s >= to) { face([at(place(s, far), low(s)), at(place(t, far), low(t)), at(place(t, far), level(t, h)), at(place(s, far), level(s, h))], out3, STONE, 'concrete'); continue; }
      face([at(place(s, far), low(s)), at(place(t, far), low(t)), at(place(t, far), up(t)), at(place(s, far), up(s))], out3, white);
      face([at(place(s, near), level(s, h) - 0.1), at(place(t, near), level(t, h) - 0.1), at(place(t, near), up(t)), at(place(s, near), up(s))], out3.map(v => -v), white);
      face([at(place(s, near), up(s)), at(place(t, near), up(t)), at(place(t, far), up(t)), at(place(s, far), up(s))], [0, 1, 0], white);
    }
  }
  for (let i = 0; i < SPLIT; i++) face([[i, -0.5], [i + 1, -0.5], [i + 1, 0], [i, 0]].map(([j, y]) => at(place(end, across(j)), lines[j](end) + y)), [way[0], 0, way[1]], STONE, 'concrete');
  // Seen from below the deck a wall closes its upper end.
  const back = a => ground(place(deck, a)) - 0.5;
  face([at(place(deck, -inner), back(-inner)), at(place(deck, inner), back(inner)), at(place(deck, inner), top - 0.03), at(place(deck, -inner), top - 0.03)], [-way[0], 0, -way[1]], white);
  // At the deck the walls end bare; at the foot in a pillar of stone.
  for (const h of [-1, 1]) {
    const near = h * inner, far = h * half, low = Math.min(ground(place(deck, far)), top) - 0.5, foot = place(to - 0.05, h * (half - THICK / 2));
    face([at(place(deck, near), low), at(place(deck, far), low), at(place(deck, far), top + WALL), at(place(deck, near), top + WALL)], [-way[0], 0, -way[1]], white);
    box(out, foot, way, [0.5, THICK + 0.12, level(to, h) - ground(foot) + WALL + 0.58], ground(foot) - 0.5, 'blank', STONE, 'blank');
  }
  // The gate, beside the guardhouse: two leaves of steel bars between posts.
  const y = Math.max(...lines.map(line => line(GATE))), HIGH = 1.9, GREEN = linear('#7f9488');
  const rail = (a, b, up) => box(out, place(GATE, (a + b) / 2), side, [b - a, 0.05, 0.06], y + up, 'zinc', GREEN, 'zinc');
  for (const a of [-inner + 0.06, -0.05, 0.05, inner - 0.06]) box(out, place(GATE, a), way, [0.08, 0.08, HIGH + 0.4], y - 0.3, 'zinc', GREEN, 'zinc');
  for (const [a, b] of [[-inner + 0.1, -0.09], [0.09, inner - 0.1]]) {
    for (const up of [0.12, HIGH * 0.5, HIGH - 0.06]) rail(a, b, up);
    const BARS = 11;
    for (let i = 1; i < BARS; i++) box(out, place(GATE, a + (b - a) * i / BARS), way, [0.025, 0.025, HIGH - 0.12], y + 0.12, 'zinc', GREEN, 'zinc');
  }
}

export const polar = (x, z, r, a) => [x + Math.cos(a) * r, z + Math.sin(a) * r];
/** Quads round an axis. Angles fall so that faces look outward. `tile` is a name, or a part of a tile. */
export function ring(out, [x, z], sides, turn, profile, tile, color) {
  for (let i = 0; i < sides; i++) {
    const a = turn - i / sides * Math.PI * 2, b = turn - (i + 1) / sides * Math.PI * 2;
    for (let k = 1; k < profile.length; k++) {
      const [r0, y0] = profile[k - 1], [r1, y1] = profile[k];
      out.quad([at(polar(x, z, r0, a), y0), at(polar(x, z, r0, b), y0), at(polar(x, z, r1, b), y1), at(polar(x, z, r1, a), y1)], Array.isArray(tile) ? tile : whole(tile), color);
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
  {
    const { name, top } = STATION_ROOF, i = prisms.findIndex(p => p.name === name), { loop, base } = prisms[i];
    prisms[i] = makePrism({ name, outline: loop, base, top });
  }
  {
    const { name, cuts } = CARPARK_DECK, i = prisms.findIndex(p => p.name === name), { loop, base } = prisms[i];
    prisms[i] = makePrism({ name, outline: recut(loop, cuts), base, top: Math.max(...deckEnds.map(end => end.y)) });
  }
  {
    const i = prisms.findIndex(p => p.name === HOTEL_FRONT.name), { name, loop, base } = prisms[i];
    prisms[i] = makePrism({ name, outline: setBack(loop, HOTEL_FRONT.line), base, top: HOTEL_FRONT.top });
  }
  const meshes = raise(prisms, ground, (prism, context) => prism.name.startsWith('Landmark') ? firstWorldTower(prism, context, +prism.name.at(-1) - 1) : building(prism, context));
  meshes.push(coveredWalk(walk, ground), helipad('Landmark_Helipad', ground));
  const tower = landmarks.get('Landmark_ChinSwee_Pagoda'), crown = landmarks.get('Landmark_GentingGrand_Crown'), sign = 'Landmark_GentingGrand_Sign';
  meshes.push(pagoda('Landmark_ChinSwee_Pagoda', tower.center, tower.min[1], { ground }));
  const radius = (crown.max[0] - crown.min[0]) / 2, height = crown.max[1] - crown.min[1];
  meshes.push(grandCrown('Landmark_GentingGrand_Crown', crown.center, radius, crown.min[1], height, prisms.find(p => p.name === GRAND_DRUM).top), grandSign(sign, crown.center, radius + 1.25, crown.min[1] + 0.6));
  return { material: { name: 'Resort', texture: await buildAtlas(), mimeType: 'image/webp', roughness: 0.82, doubleSided: false }, meshes: meshes.map(openTunnels) };
}
