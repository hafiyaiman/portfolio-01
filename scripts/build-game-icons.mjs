// Draws the icons that a phone shows on its home screen: node scripts/build-game-icons.mjs
import sharp from 'sharp';
import { BADGE, BADGE_ART } from '../components/game/ui/badgeArt.ts';

// Android may cut the icon to a circle of 80% of its width, so the badge stays inside that.
const half = BADGE.radius / .76, { x, y } = BADGE;
const rays = Array.from({ length: 18 }, (_, i) => `<path d="M${x} ${y}L${x + 600} ${y - 52}V${y + 52}Z" transform="rotate(${i * 20} ${x} ${y})"/>`).join('');
const art = BADGE_ART.map(({ d, fill, stroke = 'none', width = 0 }) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
const svg = size => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${x - half} ${y - half} ${half * 2} ${half * 2}"><rect x="${x - half}" y="${y - half}" width="100%" height="100%" fill="#ff4b2b"/><g fill="#ff7a4d" opacity=".5">${rays}</g>${art}</svg>`);

for (const size of [180, 192, 512])
  await sharp(svg(size)).flatten({ background: '#ff4b2b' }).png({ compressionLevel: 9 }).toFile(`public/img/game/icon-${size}.png`);
