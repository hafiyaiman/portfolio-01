// The pictures of the Satria: its sheet, its rally livery and its wheel, made from the ones in the original model.
import sharp from 'sharp';

/** The sheet in pixels, and where things lie on it: the body above, as on the Civic's, small pictures below. */
export const SHEET = [2048, 2560], SMALL = { side: [0, 2048, 1024, 512], mixed: [1024, 2048, 512, 512], lamps: [1536, 2048, 512, 512] };
/** The original has the body on the left of its picture and small parts on the right. Here the body gets more room, and the letters of the windows the rest. */
export const BODY = { from: 0.7634, to: 0.86 };
/** The letters on the windows: where they lie on the picture of the original's windows, and on the body part of the sheet (left, top, width, height). */
export const LETTERS = {
  left: { from: [0.022, 0.305, 0.262, 0.212], to: [0.868, 0.004, 0.128, 0.104] },
  right: { from: [0.716, 0.168, 0.262, 0.212], to: [0.868, 0.112, 0.128, 0.104] },
  rear: { from: [0.742, 0.69, 0.158, 0.1], to: [0.868, 0.22, 0.128, 0.081] },
};

const raw = async picture => { const { data, info } = await picture.removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height }; };
const image = ({ data, width, height }) => sharp(data, { raw: { width, height, channels: 3 } });
/** Yellow of the body in any shade. */
const isPaint = (r, g, b) => r > 24 && Math.abs(g / r - 0.785) < 0.09 && b < r * 0.3;
const YELLOW = 198;

/** Larger, with clean edges where the original has steps: smoothed, then sharpened, but never beyond the colours around. */
async function enlarged(picture, width, height, smooth, sharpen = 2.2) {
  const big = await raw(sharp(await picture.resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).blur(smooth).png().toBuffer()));
  const soft = await raw(image(big).blur(smooth * 1.5)), { data } = big, out = Buffer.alloc(data.length), row = width * 3, reach = Math.max(1, Math.round(smooth));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
    const i = y * row + x * 3 + c;
    let low = 255, high = 0;
    for (const dy of [-reach, 0, reach]) for (const dx of [-reach, 0, reach]) {
      const value = data[Math.min(height - 1, Math.max(0, y + dy)) * row + Math.min(width - 1, Math.max(0, x + dx)) * 3 + c];
      if (value < low) low = value;
      if (value > high) high = value;
    }
    out[i] = Math.min(high, Math.max(low, data[i] + sharpen * (data[i] - soft.data[i])));
  }
  return { data: out, width, height };
}

/** Fills what `known` leaves out from what lies around it. */
function filled(values, known, width, height) {
  if (width < 2 || height < 2) return values;
  const w = width >> 1, h = height >> 1, sums = new Float32Array(w * h), counts = new Float32Array(w * h);
  for (let y = 0; y < h * 2; y++) for (let x = 0; x < w * 2; x++) if (known[y * width + x]) { const at = (y >> 1) * w + (x >> 1); sums[at] += values[y * width + x]; counts[at]++; }
  for (let i = 0; i < sums.length; i++) if (counts[i]) sums[i] /= counts[i];
  const small = filled(sums, counts, w, h), out = Float32Array.from(values);
  const at = (x, y) => small[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (!known[y * width + x]) {
    const fx = x / 2 - 0.25, fy = y / 2 - 0.25, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    out[y * width + x] = (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
  }
  return out;
}

const onBody = box => box.map((value, i) => value / 1932 / (i % 2 ? 1 : BODY.from));
/** Stickers and stripes on the original's body picture (left, top, right, bottom, of 1932). What is black elsewhere, such as vents, is no sticker. */
const STICKERS = [
  [362, 84, 474, 120], [1006, 84, 1116, 120], [378, 130, 568, 202], [936, 130, 1112, 202], [652, 142, 824, 188],
  [246, 186, 352, 462], [1112, 186, 1232, 462], [560, 284, 692, 470], [556, 496, 912, 658], [478, 286, 534, 472], [946, 286, 1006, 472],
  [226, 552, 306, 640], [1150, 548, 1254, 640], [102, 592, 312, 1100], [250, 590, 340, 846], [1166, 592, 1378, 1100], [1142, 592, 1226, 846], [1126, 940, 1220, 1000], [250, 940, 346, 1000],
  [146, 1042, 346, 1250], [246, 1200, 386, 1552], [1114, 1042, 1330, 1250], [1094, 1200, 1256, 1552],
  [522, 700, 952, 768], [522, 782, 952, 838], [542, 1056, 938, 1292], [636, 1552, 848, 1598], [360, 1698, 440, 1818], [1046, 1698, 1124, 1818], [460, 1696, 1020, 1754],
  [330, 1572, 456, 1696], [1022, 1572, 1152, 1696],
].map(onBody);
/** The underside of the wing and the hollows of the front bumper, which are dark all over. */
const DARK = [[522, 782, 952, 838], [362, 84, 474, 120], [1006, 84, 1116, 120]].map(onBody);
/** The original's number plates: the game puts the player's own there. */
const PLATES = [[652, 142, 824, 188], [636, 1552, 848, 1598]].map(onBody);

/** The body without its stickers, as shades of `tone` where it is painted. */
function plain({ data, width, height }, boxes, tone) {
  const shade = new Float32Array(width * height), known = new Uint8Array(width * height), wanted = new Uint8Array(width * height), out = Buffer.from(data);
  for (let i = 0; i < known.length; i++) if (isPaint(data[i * 3], data[i * 3 + 1], data[i * 3 + 2])) { known[i] = 1; shade[i] = data[i * 3] / YELLOW; }
  for (const [left, top, right, bottom] of boxes) for (let y = Math.floor(top * height); y < bottom * height; y++) for (let x = Math.floor(left * width); x < right * width; x++) wanted[y * width + x] = 1;
  // The edge of a sticker is a mixture, which often passes for a dark yellow.
  const clean = known.slice();
  for (let y = 3; y < height - 3; y++) for (let x = 3; x < width - 3; x++) {
    const i = y * width + x;
    if (wanted[i] && known[i]) for (let dy = -3; dy <= 3 && clean[i]; dy++) for (let dx = -3; dx <= 3; dx++) if (!known[i + dy * width + dx]) { clean[i] = 0; break; }
  }
  // Only lit paint is taken for the places of stickers, or the shadows at the edges of the panels would spread. 
  const below = i => { const x = i % width / width, y = i / width / height; return DARK.some(([left, top, right, bottom]) => x > left && x < right && y > top && y < bottom); };
  for (let i = 0; i < clean.length; i++) if (wanted[i] && !below(i) && shade[i] < 0.6) clean[i] = 0;
  const whole = filled(shade, clean.map((yes, i) => yes && (shade[i] > 0.85 || below(i)) ? 1 : 0), width, height);
  for (let i = 0; i < known.length; i++) if (known[i] || wanted[i]) for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.min(255, (wanted[i] && !clean[i] ? whole[i] : shade[i]) * tone[c]);
  return { data: out, width, height };
}

const FLAGS = `<g id="uk"><rect width="60" height="36" fill="#1b2f7c"/><path d="M0 0L60 36M60 0L0 36" stroke="#fff" stroke-width="8"/><path d="M0 0L60 36M60 0L0 36" stroke="#c8142f" stroke-width="3"/><path d="M30 0V36M0 18H60" stroke="#fff" stroke-width="12"/><path d="M30 0V36M0 18H60" stroke="#c8142f" stroke-width="7"/></g>
<g id="au"><rect width="60" height="36" fill="#1b2f7c"/><use href="#uk" transform="scale(.5)"/>${[[15, 27, 4.4], [45, 30, 3], [45, 7, 3], [37, 16, 3], [53, 14, 3], [49, 21, 1.8]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`).join('')}</g>`;
/** The crew's names and the number, drawn again: on the original they are a few pixels high. Upside down, as everything on the sheet. */
function letters(which, width, height) {
  const [, , w, h] = LETTERS[which].from.map(value => value * 760), number = (x, y, size) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" fill="#f39a35" letter-spacing="2">34</text>`;
  const names = (x, flags) => `<g font-size="25" font-weight="700" fill="#fff"><text x="${x}" y="115" textLength="116" lengthAdjust="spacingAndGlyphs">A.McRae</text><text x="${x}" y="149" textLength="116" lengthAdjust="spacingAndGlyphs">W.Hayes</text></g><use href="#uk" transform="translate(${flags} 93) scale(.78)"/><use href="#au" transform="translate(${flags} 127) scale(.78)"/>`;
  const drawn = which === 'rear' ? number(4, 72, 88) : which === 'left' ? number(6, 78, 94) + names(16, 144) : number(86, 78, 94) + names(4, 131);
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" font-family="Arial, Helvetica, sans-serif"><defs>${FLAGS}</defs>${drawn}</svg>`)).flip().png().toBuffer();
}

const crop = async (picture, left, share) => { const { width, height } = await sharp(picture).metadata(); return sharp(await sharp(picture).extract({ left: Math.round(left * width), top: 0, width: Math.round(share * width), height }).png().toBuffer()); };

/** The livery as a picture of its own: clear only between the letters of the windows. */
export async function livery(pictures, size) {
  const width = Math.round(size * BODY.to), body = await enlarged(await crop(pictures[0], 0, BODY.from), width, size, size / 2048 * 0.9);
  const without = plain(body, PLATES, [198, 155, 2]);
  const places = await Promise.all(Object.entries(LETTERS).map(async ([which, { to }]) => {
    const [left, top, w, h] = to.map(value => Math.round(value * size));
    return { input: await letters(which, w, h), left, top };
  }));
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: await image(without).png().toBuffer(), left: 0, top: 0 }, ...places]).webp({ quality: 90, smartSubsample: true });
}

/** What lies under a livery: white where the chosen colour comes. */
export async function sheet(pictures, width) {
  const wide = Math.round(SHEET[0] * BODY.to), put = async (picture, [left, top, w, h]) => ({ input: await picture.resize(w, h, { fit: 'fill' }).png().toBuffer(), left, top });
  const body = plain(await enlarged(await crop(pictures[0], 0, BODY.from), wide, 2048, 0.8), STICKERS, [255, 255, 255]);
  // The small parts on the right lie on their side here.
  const { data, width: w, height: h } = await raw(await crop(pictures[0], BODY.from, 1 - BODY.from)), turned = Buffer.alloc(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) turned[(x * h + y) * 3 + c] = data[(y * w + x) * 3 + c];
  const whole = await sharp({ create: { width: SHEET[0], height: SHEET[1], channels: 3, background: '#050505' } }).composite([
    { input: await image(body).png().toBuffer(), left: 0, top: 0 },
    await put(image({ data: turned, width: h, height: w }), SMALL.side), await put(sharp(pictures[1]), SMALL.mixed), await put(image(await enlarged(sharp(pictures[2]), 512, 512, 0.9, 1.6)), SMALL.lamps),
  ]).png().toBuffer();
  return sharp(whole).resize(width).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer();
}

/** Rim and tire side by side. */
export async function wheel(pictures, height) {
  const parts = await Promise.all([4, 5].map(async (n, i) => ({ input: await image(await enlarged(sharp(pictures[n]), 1024, 1024, 0.9, 1.4)).png().toBuffer(), left: i * 1024, top: 0 })));
  return sharp(await sharp({ create: { width: 2048, height: 1024, channels: 3, background: '#000' } }).composite(parts).png().toBuffer()).resize(height * 2, height).jpeg({ quality: 88 }).toBuffer();
}
