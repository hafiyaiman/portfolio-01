// Shapes and painted surfaces of what stands on the roof circuit. Pictures are drawn in the browser, so nothing needs to be downloaded.
import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, LatheGeometry, SRGBColorSpace, Vector2 } from "three";
import { BARRIER, CIRCUIT_PAINT, deckNormal, TYRES } from "./circuitLayout.ts";
import { roofSurface } from "./roofStrip.ts";

/** The same picture every time. */
export function randomFrom(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
export function picture(width: number, height: number, paint: (draw: CanvasRenderingContext2D, random: () => number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext("2d")!, randomFrom(width * 7 + height));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
/** Dirt and scratches over everything drawn so far. */
export function wear(draw: CanvasRenderingContext2D, random: () => number, width: number, height: number, specks: number, scratches: number) {
  for (let i = 0; i < specks; i++) {
    draw.fillStyle = `rgba(${random() < 0.6 ? "52,44,34" : "20,20,22"},${0.04 + random() * 0.14})`;
    const size = 1 + random() * 5;
    draw.beginPath(); draw.ellipse(random() * width, random() * height, size, size * (0.4 + random()), random() * 3, 0, 7); draw.fill();
  }
  for (let i = 0; i < scratches; i++) {
    const x = random() * width, y = random() * height;
    draw.strokeStyle = random() < 0.5 ? "rgba(25,24,24,0.4)" : "rgba(235,230,222,0.35)";
    draw.lineWidth = 0.6 + random() * 1.8;
    draw.beginPath(); draw.moveTo(x, y); draw.lineTo(x + (random() - 0.5) * 110, y + (random() - 0.5) * 12); draw.stroke();
  }
}

/** Moulded plastic, pale so that the colour of each barrier tints it: ribs, the slots for a fork lift, a filler cap, dirt from the road and black rubber. */
export const barrierTexture = () => picture(1024, 512, (draw, random) => {
  const shade = draw.createLinearGradient(0, 0, 0, 512);
  shade.addColorStop(0, "#e9e7e2"); shade.addColorStop(0.55, "#dcd9d2"); shade.addColorStop(1, "#a59c8d");
  draw.fillStyle = shade; draw.fillRect(0, 0, 1024, 512);
  for (const x of [130, 385, 640, 895]) {
    const rib = draw.createLinearGradient(x - 34, 0, x + 34, 0);
    rib.addColorStop(0, "rgba(40,30,25,0)"); rib.addColorStop(0.25, "rgba(40,30,25,0.5)"); rib.addColorStop(0.5, "rgba(255,255,255,0.35)"); rib.addColorStop(0.8, "rgba(40,30,25,0.35)"); rib.addColorStop(1, "rgba(40,30,25,0)");
    draw.fillStyle = rib; draw.fillRect(x - 34, 70, 68, 330);
  }
  draw.fillStyle = "rgba(20,17,15,0.85)";
  for (const x of [230, 670]) { draw.beginPath(); draw.roundRect(x, 440, 130, 46, 10); draw.fill(); }
  // The seams of the mould, and the joints to the next barrier.
  draw.fillStyle = "rgba(30,24,20,0.45)"; draw.fillRect(0, 62, 1024, 4); draw.fillRect(0, 404, 1024, 5); draw.fillRect(0, 0, 10, 512); draw.fillRect(1014, 0, 10, 512);
  for (let i = 0; i < 26; i++) {
    const x = random() * 1024, long = 50 + random() * 170, y = 230 + random() * 210, run = draw.createLinearGradient(x, 0, x + long, 0);
    run.addColorStop(0, "rgba(18,18,20,0)"); run.addColorStop(0.4, `rgba(18,18,20,${0.15 + random() * 0.4})`); run.addColorStop(1, "rgba(18,18,20,0)");
    draw.fillStyle = run; draw.fillRect(x, y, long, 2 + random() * 9);
  }
  wear(draw, random, 1024, 512, 900, 120);
});

/** Orange plastic with two bands of reflecting film above, a foot of black rubber below. */
export const coneTexture = () => picture(256, 512, (draw, random) => {
  draw.fillStyle = "#d9480f"; draw.fillRect(0, 0, 256, 512);
  for (const [y, tall] of [[110, 74], [226, 56]]) {
    draw.fillStyle = "#d8d8d2"; draw.fillRect(0, y, 256, tall);
    draw.strokeStyle = "rgba(120,125,128,0.5)"; draw.lineWidth = 1;
    for (let x = -80; x < 256; x += 9) { draw.beginPath(); draw.moveTo(x, y); draw.lineTo(x + tall, y + tall); draw.moveTo(x + tall, y); draw.lineTo(x, y + tall); draw.stroke(); }
  }
  const dirt = draw.createLinearGradient(0, 250, 0, 400);
  dirt.addColorStop(0, "rgba(45,35,28,0)"); dirt.addColorStop(1, "rgba(45,35,28,0.55)");
  draw.fillStyle = dirt; draw.fillRect(0, 250, 256, 150);
  draw.fillStyle = "#1c1c1d"; draw.fillRect(0, 400, 256, 112);
  wear(draw, random, 256, 512, 260, 60);
});

/** Four old tyres from top to bottom: side walls with rings, treads with grooves, and paint that has worn off the middle of each. */
export const tyreTexture = () => picture(512, 512, (draw, random) => {
  draw.fillStyle = "#c9c6bf"; draw.fillRect(0, 0, 512, 512);
  for (let tyre = 0; tyre < 4; tyre++) {
    const y = tyre * 128;
    const gap = draw.createLinearGradient(0, y, 0, y + 128);
    gap.addColorStop(0, "rgba(8,8,9,0.95)"); gap.addColorStop(0.2, "rgba(25,24,24,0.35)"); gap.addColorStop(0.5, "rgba(25,24,24,0.1)"); gap.addColorStop(0.8, "rgba(25,24,24,0.4)"); gap.addColorStop(1, "rgba(8,8,9,0.95)");
    draw.fillStyle = gap; draw.fillRect(0, y, 512, 128);
    draw.fillStyle = "rgba(14,14,15,0.8)";
    for (const line of [46, 64, 82]) draw.fillRect(0, y + line - 2, 512, 4);
    for (let x = 0; x < 512; x += 16) { draw.save(); draw.translate(x, y + 30); draw.transform(1, 0, 0.35, 1, 0, 0); draw.fillRect(0, 0, 4, 14); draw.fillRect(0, 54, 4, 14); draw.restore(); }
    for (let i = 0; i < 24; i++) { draw.fillStyle = `rgba(22,22,23,${0.3 + random() * 0.5})`; draw.beginPath(); draw.ellipse(random() * 512, y + 25 + random() * 78, 3 + random() * 20, 2 + random() * 9, 0, 0, 7); draw.fill(); }
  }
  wear(draw, random, 512, 512, 500, 50);
});

export class Shape {
  positions: number[] = []; normals: number[] = []; uvs: number[] = []; colors: number[] = [];
  /** Corners against the clock, seen from outside. */
  quad(corners: readonly (readonly number[])[], uv: readonly (readonly number[])[], normal: readonly number[], color?: Color) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.positions.push(...corners[i]); this.normals.push(...normal);
      if (color) this.colors.push(color.r, color.g, color.b); else this.uvs.push(...uv[i]);
    }
  }
  geometry() {
    const made = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(this.positions, 3)).setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    if (this.uvs.length) made.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    if (this.colors.length) made.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    return made;
  }
}

/** One barrier along x, standing on y = 0: a broad foot, slanted sides and a narrow top. */
export function barrierGeometry() {
  const { long, wide, high } = BARRIER, out = new Shape(), half = long / 2 - 0.015;
  const side = [[wide / 2, 0], [wide / 2, 0.2], [0.13, 0.52], [0.09, high - 0.04], [0.06, high]], V = [0, 0.2, 0.52, 0.86, 0.88];
  for (const way of [1, -1]) for (let i = 1; i < side.length; i++) {
    const [z0, y0] = side[i - 1], [z1, y1] = side[i], rise = Math.hypot(z0 - z1, y1 - y0), a = -half * way, b = half * way;
    out.quad([[a, y0, z0 * way], [b, y0, z0 * way], [b, y1, z1 * way], [a, y1, z1 * way]], [[0, V[i - 1]], [1, V[i - 1]], [1, V[i]], [0, V[i]]], [0, (z0 - z1) / rise, way * (y1 - y0) / rise]);
  }
  const top = side[side.length - 1][0];
  out.quad([[-half, high, top], [half, high, top], [half, high, -top], [-half, high, -top]], [[0, 0.9], [1, 0.9], [1, 1], [0, 1]], [0, 1, 0]);
  for (const way of [1, -1]) for (let i = 1; i < side.length; i++) {
    const [z0, y0] = side[i - 1], [z1, y1] = side[i];
    out.quad([[half * way, y0, z0 * way], [half * way, y0, -z0 * way], [half * way, y1, -z1 * way], [half * way, y1, z1 * way]], [[0.02, V[i - 1]], [0.2, V[i - 1]], [0.2, V[i]], [0.02, V[i]]], [way, 0, 0]);
  }
  return out.geometry();
}

/** One cone, 70 cm high, on a square foot. */
export function coneGeometry() {
  const out = new Shape(), SIDES = 14, foot = 0.2, thick = 0.035, high = 0.7, wide = 0.145, tip = 0.028, slope = (wide - tip) / (high - thick), BLACK = 0.1;
  for (let i = 0; i < SIDES; i++) {
    const [a, b] = [i, i + 1].map(k => k / SIDES * Math.PI * 2), at = (r: number, angle: number, y: number) => [Math.sin(angle) * r, y, Math.cos(angle) * r], mid = (a + b) / 2, long = Math.hypot(1, slope);
    out.quad([at(wide, a, thick), at(wide, b, thick), at(tip, b, high), at(tip, a, high)], [[i / SIDES, 0.23], [(i + 1) / SIDES, 0.23], [(i + 1) / SIDES, 1], [i / SIDES, 1]], [Math.sin(mid) / long, slope / long, Math.cos(mid) / long]);
    out.quad([at(tip, a, high), at(tip, b, high), at(0.001, b, high - 0.01), at(0.001, a, high - 0.01)], [[0, 0.98], [0.1, 0.98], [0.1, 1], [0, 1]], [0, 1, 0]);
  }
  const f = foot, flat = [[0, 0], [1, 0], [1, BLACK * 2], [0, BLACK * 2]], edge = [[0, 0], [1, 0], [1, BLACK], [0, BLACK]];
  out.quad([[-f, thick, f], [f, thick, f], [f, thick, -f], [-f, thick, -f]], flat, [0, 1, 0]);
  out.quad([[-f, 0, -f], [f, 0, -f], [f, 0, f], [-f, 0, f]], flat, [0, -1, 0]);
  out.quad([[-f, 0, f], [f, 0, f], [f, thick, f], [-f, thick, f]], edge, [0, 0, 1]);
  out.quad([[f, 0, -f], [-f, 0, -f], [-f, thick, -f], [f, thick, -f]], edge, [0, 0, -1]);
  out.quad([[f, 0, f], [f, 0, -f], [f, thick, -f], [f, thick, f]], edge, [1, 0, 0]);
  out.quad([[-f, 0, -f], [-f, 0, f], [-f, thick, f], [-f, thick, -f]], edge, [-1, 0, 0]);
  return out.geometry();
}

/** Four tyres on each other, hollow at the top. */
export function tyreGeometry() {
  const { radius, high } = TYRES, each = high / 4, line: Vector2[] = [];
  for (let tyre = 0; tyre < 4; tyre++) for (const [r, y] of [[0.8, 0.02], [0.95, 0.12], [1, 0.3], [1, 0.7], [0.95, 0.88], [0.8, 0.98]]) line.push(new Vector2(radius * r, (tyre + y) * each));
  line.push(new Vector2(radius * 0.56, high - 0.015), new Vector2(radius * 0.5, high - 0.12), new Vector2(0.001, high - 0.3));
  const made = new LatheGeometry(line, 18), { position, uv } = made.attributes;
  // Rows of the picture go by height. The hollow is dark like the joints.
  for (let i = 0; i < position.count; i++) if (i % line.length >= 24) uv.setY(i, 0.998); else uv.setY(i, position.getY(i) / high);
  return made;
}

/** Tape and paint of the circuit, just above the deck and its bays. */
export function paintGeometry() {
  const out = new Shape(), colors = { yellow: new Color("#e8b10c"), white: new Color("#e9e8e0"), red: new Color("#b5201a"), black: new Color("#17181a") }, ABOVE = 0.042;
  for (const { corners, color } of CIRCUIT_PAINT) {
    const [[ax, az], [bx, bz], [cx, cz]] = corners, faceUp = (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0, ring = faceUp ? corners : [...corners].reverse();
    out.quad(ring.map(([x, z]) => [x, roofSurface(x, z) + ABOVE, z]), [], deckNormal(ax, az), colors[color]);
  }
  return out.geometry();
}
