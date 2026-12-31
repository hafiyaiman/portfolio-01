import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

/** The GLB keeps a usable base atlas. The original image is a separately cacheable upgrade. */
export async function splitAtlas(directory, name, image, views, divisor) {
  const full = views[image.bufferView];
  const hash = createHash('sha256').update(full).digest('hex').slice(0, 12);
  const file = `${name}-${hash}.${image.mimeType === 'image/webp' ? 'webp' : image.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`;
  const source = sharp(full);
  const { width, height } = await source.metadata();
  source.resize(Math.floor(width / divisor), Math.floor(height / divisor));
  views[image.bufferView] = await (image.mimeType === 'image/webp'
    ? source.webp({ quality: 88, alphaQuality: 100, exact: true })
    : source.toFormat(image.mimeType === 'image/jpeg' ? 'jpeg' : 'png')).toBuffer();
  image.extras = { ...image.extras, highDetail: file };
  await fs.writeFile(path.join(directory, file), full);
}

/** Each ground channel is a separate noise mask, including the alpha channel. */
export async function halfGround(full) {
  const { data, info: { width, height } } = await sharp(full).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const small = Buffer.alloc(width * height);
  let at = 0;
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) for (let c = 0; c < 4; c++) {
    const i = (y * width + x) * 4 + c;
    small[at++] = Math.round((data[i] + data[i + 4] + data[i + 4 * width] + data[i + 4 * width + 4]) / 4);
  }
  return sharp(small, { raw: { width: width / 2, height: height / 2, channels: 4 } })
    .webp({ lossless: true, exact: true }).toBuffer();
}
