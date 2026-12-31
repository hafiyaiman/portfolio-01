// Makes the liveries of the Civic, public/models/civic-{polis,spoon}.webp, from pictures for GTA V. The originals stay out of this repository.
// The police one was made for this model. The Spoon Sports one was made for another model of the same car, so it is laid on by where each point of the body is.
// Run: node --experimental-strip-types scripts/build-civic-liveries.mjs <car.yft> <police3.ytd> <fk8_sign_1.png>
import sharp from 'sharp';
import { LETTERS } from './cars/civicLetters.mjs';
import { readYft, readYtd } from './cars/rsc7.mjs';

const [car, police, spoon] = process.argv.slice(2);
if (!spoon) throw new Error('Give the paths of the car (.yft), of its paint (.ytd) and of the Spoon Sports picture (.png).');
const SIZE = 2048, save = (picture, name) => picture.webp({ quality: 90, smartSubsample: true }).toFile(`public/models/civic-${name}.webp`);

const { data, width, height } = (await readYtd(police)).get('template');
// Its alpha says how shiny it is, not what is see-through.
await save(sharp(data, { raw: { width, height, channels: 4 } }).removeAlpha().resize(SIZE), 'polis');

// Places on both pictures are in 1400ths of their size, and places on the car in metres: x to the right, y ahead, z up.
const UNIT = 1400;
// Below the lowest line of the original its last row goes on.
const side = ([, y, z]) => [271 + (1.299 - y) * 325, Math.min(1343, 1008 + (0.61 - z) * 325)];
const PANELS = {
  bonnet: ([x, y]) => [24 + (2.096 - y) * 307, 808 - x * 305],
  left: side,
  // The same upside down.
  right: place => { const [u, v] = side(place); return [u, 1621 - v]; },
  front: ([x, , z]) => [549 - x * 289, 78 + (-0.043 - z) * 314],
};
/** The panel that a corner of the body belongs to. The others are plain in the original. */
function panelOf(bone, u, v) {
  if (u > 1030 && u < 1135 && v > 1320) return /^door/.test(bone) ? 'mirror' : 'small';
  if (bone === 'bonnet') return 'bonnet';
  if (u < 800 && v < 440) return 'rear';
  if (u < 1130 && v > 645 && v < 1021) return 'right';
  if (u < 1130 && v >= 1021) return 'left';
  if (u < 800 && v > 440 && v < 640) return 'front';
}

const from = await sharp(spoon).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), pixels = from.data, wide = from.info.width, scale = wide / UNIT;
const at = (u, v) => (Math.min(wide - 1, Math.max(0, Math.round(v * scale))) * wide + Math.min(wide - 1, Math.max(0, Math.round(u * scale)))) * 4;
const colorAt = (u, v) => [...pixels.subarray(at(u, v), at(u, v) + 3)], ground = colorAt(700, 800), blue = colorAt(500, 1345);
/** As on the pictures of the original car: the light in this game leaves its colours paler. */
const DEEPER = [[ground, [247, 188, 8]], [blue, [16, 92, 232]]];
const deepen = color => {
  for (const [old, deep] of DEEPER) {
    const near = 1 - Math.hypot(...color.map((x, n) => x - old[n])) / 70;
    if (near > 0) return color.map((x, n) => x + (deep[n] - old[n]) * near);
  }
  return color;
};
// Twice the size, made smaller at the end for smooth edges.
const BIG = SIZE * 2, picture = Buffer.alloc(BIG * BIG * 3);
for (let i = 0; i < picture.length; i++) picture[i] = DEEPER[0][1][i % 3];
for (const mesh of (await readYft(car)).body) {
  if ((mesh.second ?? mesh.picture) !== 'template') continue;
  const uvs = mesh.second ? mesh.uvs2 : mesh.uvs;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const corners = [...mesh.indices.subarray(i, i + 3)], spots = corners.map(v => [uvs[v * 2], uvs[v * 2 + 1]]);
    // Hidden edges of the doors lie in the corner of the picture.
    if (spots.some(([u, v]) => u < 0.002 && v < 0.002)) continue;
    const [mu, mv] = [0, 1].map(axis => (spots[0][axis] + spots[1][axis] + spots[2][axis]) / 3 * UNIT), points = corners.map(v => [...mesh.positions.subarray(v * 3, v * 3 + 3)]), faces = [0, 1].map(axis => Math.abs(corners.reduce((sum, v) => sum + mesh.normals[v * 3 + axis], 0)));
    let name = panelOf(mesh.bones[corners[0]], mu, mv);
    // Round the corners of the bumpers the sides go on.
    if ((name === 'front' || name === 'rear') && faces[0] > faces[1]) name = points[0][0] < 0 ? 'left' : 'right';
    const panel = PANELS[name];
    if (!panel && name !== 'mirror') continue;
    const places = panel ? points.map(panel) : [[0, 0], [0, 0], [0, 0]], [[ax, ay], [bx, by], [cx, cy]] = spots.map(spot => spot.map(x => x * BIG));
    // Everything ahead of the doors is blue, also where the original ends sooner, up to the bars below the windscreen.
    const nose = name === 'front' || name === 'bonnet' || points.every(([, y, z]) => y > 1.5 || y > 0.8 && z < 0.08);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-3) continue;
    // A little over the edge, so that no gap shows between two triangles.
    // The mirrors are tiny on the picture, so more there.
    const rim = name === 'mirror' ? 14 : 3, over = rim * Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - bx, cy - by), Math.hypot(ax - cx, ay - cy)) / Math.abs(area);
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy)) - rim); y <= Math.min(BIG - 1, Math.max(ay, by, cy) + rim); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - rim); x <= Math.min(BIG - 1, Math.max(ax, bx, cx) + rim); x++) {
      const a = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area, b = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area, c = 1 - a - b;
      if (Math.min(a, b, c) < -over) continue;
      const pixel = at(a * places[0][0] + b * places[1][0] + c * places[2][0], a * places[0][1] + b * places[1][1] + c * places[2][1]), solid = pixels[pixel + 3] / 255;
      const bare = nose && ground.every((x, n) => Math.abs(x - pixels[pixel + n]) < 40);
      const color = name === 'mirror' ? [10, 10, 11] : deepen(bare ? blue : ground.map((x, n) => x + (pixels[pixel + n] - x) * solid));
      for (let n = 0; n < 3; n++) picture[(y * BIG + x) * 3 + n] = color[n];
    }
  }
}
/** The letters on the windows: which part of the original, and how far it is turned. */
const CUTS = { banner: [536, 712, 36, 190, 270], rear: [1168, 696, 44, 226, 90], left: [816, 1044, 160, 62, 0], right: [816, 515, 160, 62, 180] };
const inPixels = x => Math.round(x / UNIT * SIZE), windows = [];
for (const [name, [left, top, width, height, turn]] of Object.entries(CUTS)) {
  const [toLeft, toTop, w, h] = LETTERS[name].map(inPixels), cut = [left, top, width, height].map(x => Math.round(x * scale)), banner = name === 'banner';
  const turned = await sharp(await sharp(spoon).extract({ left: cut[0], top: cut[1], width: cut[2], height: cut[3] }).rotate(turn).png().toBuffer())
    .resize(banner ? Math.round(w * 0.6) : w, banner ? Math.round(h * 0.64) : h, { fit: 'fill' }).png().toBuffer();
  if (banner) windows.push({ input: { create: { width: w, height: h, channels: 3, background: { r: DEEPER[1][1][0], g: DEEPER[1][1][1], b: DEEPER[1][1][2] } } }, left: toLeft, top: toTop }, { input: turned, left: toLeft + Math.round(w * 0.2), top: toTop + Math.round(h * 0.18) });
  else windows.push({ input: turned, left: toLeft, top: toTop });
}
const hole = [686, 0, 328, 160].map(inPixels);
/** The address, which goes on the strip below the boot lid. */
const cut = [1036, 164, 122, 20].map(x => Math.round(x * scale)), strip = 180 / UNIT * SIZE;
const plain = await sharp(spoon).extract({ left: cut[0], top: cut[1], width: cut[2], height: cut[3] }).removeAlpha().raw().toBuffer();
for (let i = 0; i < plain.length; i += 3) plain.set(deepen([...plain.subarray(i, i + 3)]), i);
const address = await sharp(plain, { raw: { width: cut[2], height: cut[3], channels: 3 } }).resize(Math.round(strip)).png().toBuffer();
await save(sharp(await sharp(picture, { raw: { width: BIG, height: BIG, channels: 3 } }).resize(SIZE).ensureAlpha().png().toBuffer()).composite([
  { input: { create: { width: hole[2], height: hole[3], channels: 4, background: '#fff' } }, left: hole[0], top: hole[1], blend: 'dest-out' }, ...windows,
  { input: address, left: Math.round(400 / UNIT * SIZE - strip / 2), top: Math.round(312 / UNIT * SIZE) },
  // Door frames and other insides are black.
  { input: { create: { width: 259, height: 187, channels: 3, background: '#000' } }, left: 1789, top: 1861 },
]), 'spoon');
