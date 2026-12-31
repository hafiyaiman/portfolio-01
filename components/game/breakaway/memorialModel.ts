import { BufferAttribute, BufferGeometry, CanvasTexture, ExtrudeGeometry, IcosahedronGeometry, PlaneGeometry, Shape, SRGBColorSpace } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Memorial } from "./breakControl.ts";

/** Metres. */
const BOARD = { half: 0.36, foot: 0.42, shoulder: 0.98, top: 1.2, thick: 0.045 }, POST = { half: 0.045, x: 0.24, thick: 0.07 };
/** The lower part of the picture is bare wood, for the posts and the edges. */
const SIZE = 512, BARE = 96;

/** The same numbers every time, so that no stone moves between two visits. */
const chance = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

function plank(points: [number, number][], thick: number, z: number, board: boolean) {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const geometry = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 }).translate(0, 0, z - thick / 2);
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    if (board && normal.getZ(i) > 0.5) uv.setXY(i, 0.5 + x / (2 * BOARD.half + 0.02), BARE / SIZE + (1 - BARE / SIZE) * ((y - BOARD.foot + 0.01) / (BOARD.top - BOARD.foot + 0.02)));
    else uv.setXY(i, y * 0.8, 0.01 + (BARE / SIZE - 0.02) * (0.5 + (Math.abs(normal.getX(i)) > 0.5 ? position.getZ(i) : x) * 0.6));
  }
  return geometry;
}

export function woodGeometry() {
  const { half, foot, shoulder, top, thick } = BOARD;
  const parts = [plank([[-half, foot], [half, foot], [half, shoulder], [0, top], [-half, shoulder]], thick, 0, true)];
  for (const x of [-POST.x, POST.x]) parts.push(plank([[x - POST.half, -0.3], [x + POST.half, -0.3], [x + POST.half, shoulder - 0.06], [x - POST.half, shoulder - 0.06]], POST.thick, -0.062, false));
  const joined = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  return joined;
}

/** Boulders laid round the posts. */
export function stoneGeometry() {
  const parts = Array.from({ length: 13 }, (_, n) => {
    const stone = new IcosahedronGeometry(1, 2), { position } = stone.attributes, row = n < 9 ? 0 : 1;
    const x = row ? (n - 10.5) * 0.17 : (n - 4) * 0.115, size = 0.085 + 0.045 * chance(n + 1), z = row ? 0.05 : (n % 2 ? 0.13 : -0.1) + 0.05 * chance(n + 20);
    const grey = 0.24 + 0.2 * chance(n + 50), colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const a = position.getX(i), b = position.getY(i), c = position.getZ(i);
      const bump = 1 + 0.16 * Math.sin(a * 3.1 + n * 2.3) * Math.cos(c * 2.7 + n) + 0.1 * Math.sin(b * 5.3 + a * 4.1 + n);
      position.setXYZ(i, x + a * size * bump * 1.25, (row ? 0.13 : 0.03) + b * size * bump * 0.8, z + c * size * bump);
      colors.set([grey * 1.04, grey, grey * 0.93], i * 3);
    }
    stone.computeVertexNormals();
    return stone.setAttribute("color", new BufferAttribute(colors, 3));
  });
  const joined = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  return joined;
}

/** Two bunches that lean on the stones, each of crossed cards. */
export function flowerGeometry(): BufferGeometry {
  const parts = [[-0.27, 0.16, 0.5], [0.26, 0.2, -0.4]].flatMap(([x, z, turn]) => [0, 1, 2].map(k =>
    new PlaneGeometry(0.42, 0.42).translate(0, 0.19, 0).rotateX(0.28).rotateY(turn + k * Math.PI / 3).translate(x, 0.05, z)));
  const joined = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  // Lit from above like the grass, whichever way a card faces.
  const { normal } = joined.attributes;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  return joined;
}

const painted = (canvas: HTMLCanvasElement) => { const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4; return texture; };
function sheet(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return { canvas, draw: canvas.getContext("2d")! };
}

/** Old timber: grain, knots, cracks and the green that grows in the rain. */
function drawWood(draw: CanvasRenderingContext2D, seed: number) {
  draw.fillStyle = "#8a7a66";
  draw.fillRect(0, 0, SIZE, SIZE);
  const planks = 3, front = SIZE - BARE, high = front / planks;
  for (let p = 0; p <= planks; p++) {
    const top = p * high, tall = p < planks ? high : BARE, tone = chance(seed + p * 7);
    draw.fillStyle = `rgba(${tone > 0.5 ? "60,44,30" : "176,160,138"},${0.1 + 0.14 * tone})`;
    draw.fillRect(0, top, SIZE, tall);
    for (let i = 0; i < 95; i++) {
      const y = top + tall * chance(seed + p * 211 + i), wave = 1.5 + 4 * chance(i + p), dark = chance(i * 3 + p + seed);
      draw.strokeStyle = dark > 0.4 ? `rgba(48,34,22,${0.08 + 0.26 * chance(i + 90)})` : `rgba(206,192,170,${0.08 + 0.2 * chance(i + 91)})`;
      draw.lineWidth = 0.6 + 1.5 * chance(i + 40);
      draw.beginPath(); draw.moveTo(0, y);
      for (let x = 32; x <= SIZE; x += 32) draw.lineTo(x, Math.min(top + tall, Math.max(top, y + wave * Math.sin(x * 0.012 + i + p * 3))));
      draw.stroke();
    }
    if (p < planks) {
      const x = 60 + 390 * chance(seed + p * 13 + 5), y = top + high * (0.3 + 0.4 * chance(p + seed + 8));
      for (let r = 13; r > 1; r -= 2) { draw.strokeStyle = `rgba(42,28,18,${0.7 - r * 0.035})`; draw.lineWidth = 1.6; draw.beginPath(); draw.ellipse(x, y, r * 1.7, r, 0, 0, Math.PI * 2); draw.stroke(); }
      draw.fillStyle = "rgba(24,16,10,.85)"; draw.fillRect(0, top + high - 2.5, SIZE, 3.5);
      draw.fillStyle = "rgba(220,206,184,.3)"; draw.fillRect(0, top + high + 1, SIZE, 1.5);
      for (const nail of [128, 384]) { draw.fillStyle = "rgba(94,52,28,.45)"; draw.fillRect(nail - 2, top + 20, 4, 40); draw.fillStyle = "#2c2622"; draw.beginPath(); draw.arc(nail, top + 18, 4.2, 0, Math.PI * 2); draw.fill(); }
    }
  }
  const moss = draw.createLinearGradient(0, front, 0, front * 0.55);
  moss.addColorStop(0, "rgba(62,78,38,.55)"); moss.addColorStop(1, "rgba(62,78,38,0)");
  draw.fillStyle = moss; draw.fillRect(0, 0, SIZE, front);
}

/** Letters cut into the wood: dark inside, with light on the lower edge. */
function carve(draw: CanvasRenderingContext2D, text: string, y: number, size: number, widest: number) {
  draw.font = `700 ${size}px "Times New Roman", Tinos, serif`;
  draw.textAlign = "center"; draw.textBaseline = "middle";
  draw.fillStyle = "rgba(238,226,204,.6)"; draw.fillText(text, SIZE / 2 + 1.5, y + 2.5, widest);
  draw.fillStyle = "#1a110b"; draw.fillText(text, SIZE / 2, y, widest);
}

export function boardTexture() {
  const { canvas, draw } = sheet(SIZE);
  drawWood(draw, 1);
  return painted(canvas);
}
export function writeBoard(texture: CanvasTexture, { id, car, kmh }: Memorial) {
  const draw = (texture.image as HTMLCanvasElement).getContext("2d")!;
  drawWood(draw, id);
  carve(draw, "RIP", 158, 158, 330);
  carve(draw, car, 270, 84, 460);
  carve(draw, `${kmh} km/h`, 352, 84, 460);
  texture.needsUpdate = true;
}

/** White frangipani and orange marigolds among leaves, on nothing. */
export function flowerTexture() {
  const size = 256, { canvas, draw } = sheet(size);
  for (let i = 0; i < 26; i++) {
    const angle = -Math.PI / 2 + (chance(i + 3) - 0.5) * 2.2, long = 90 + 110 * chance(i + 70), x = 128 + Math.cos(angle) * long, y = 250 + Math.sin(angle) * long;
    draw.strokeStyle = "#3d5226"; draw.lineWidth = 3; draw.beginPath(); draw.moveTo(128, 254); draw.quadraticCurveTo(128 + (x - 128) * 0.3, y + 50, x, y); draw.stroke();
    draw.save(); draw.translate(x, y); draw.rotate(angle);
    const leaf = draw.createLinearGradient(0, -9, 0, 9); leaf.addColorStop(0, "#5f8038"); leaf.addColorStop(0.5, "#2f4a1c"); leaf.addColorStop(0.52, "#7a9a50"); leaf.addColorStop(1, "#38561f");
    draw.fillStyle = leaf; draw.beginPath(); draw.ellipse(0, 0, 25, 9, 0, 0, Math.PI * 2); draw.fill(); draw.restore();
  }
  for (let i = 0; i < 17; i++) {
    const x = 44 + 168 * chance(i + 11), y = 42 + 108 * chance(i + 31), white = i % 3 !== 0, r = white ? 21 : 17, turn = chance(i + 5) * 6;
    if (white) for (let k = 0; k < 5; k++) {
      draw.save(); draw.translate(x, y); draw.rotate(turn + k * Math.PI * 0.4);
      const petal = draw.createRadialGradient(0, 0, 1, r * 0.55, 0, r); petal.addColorStop(0, "#e9a92c"); petal.addColorStop(0.38, "#f7ecc6"); petal.addColorStop(1, "#d9d6cb");
      draw.fillStyle = petal; draw.strokeStyle = "rgba(120,112,90,.55)"; draw.lineWidth = 1; draw.beginPath(); draw.ellipse(r * 0.55, 0, r * 0.62, r * 0.36, 0.25, 0, Math.PI * 2); draw.fill(); draw.stroke(); draw.restore();
    } else for (let ring = 3; ring > 0; ring--) for (let k = 0; k < 11; k++) {
      const a = turn + ring + k * Math.PI * 2 / 11, at = r * 0.27 * ring;
      draw.fillStyle = ["#ffc247", "#f29318", "#c9620c"][ring - 1]; draw.strokeStyle = "rgba(110,46,4,.5)"; draw.lineWidth = 0.8;
      draw.beginPath(); draw.arc(x + Math.cos(a) * at, y + Math.sin(a) * at, r * 0.27, 0, Math.PI * 2); draw.fill(); draw.stroke();
    }
  }
  return painted(canvas);
}
