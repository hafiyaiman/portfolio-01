import { CanvasTexture, SRGBColorSpace, Vector3 } from "three";
import { box, join, tube } from "../environment/cableCarModels.ts";
import { SPEED_LIMIT } from "./awasRule.ts";

const STEEL = "#aab0ad", DARK = "#2b2f31", CONCRETE = "#8d8b84", YELLOW = "#d9a514", PALE = "#d9dad3";
/** Metres. The pole stands on the left of the driver, who looks at it from +z, and its arm reaches to the right over the rail. */
export const HEAD = { x: 1.25, y: 5.35, z: 0.42 };
export const FLASH = { x: HEAD.x, y: 4.78, z: 0.3, wide: 0.44, high: 0.2 };
export const SIGN = { wide: 1.5, high: 2.1, foot: 1.35 };
const at = (x: number, y: number, z = 0) => new Vector3(x, y, z);

/** Pole, arm, housing with a hood, and the cabinet at the foot. The pole goes on into the ground, wherever that begins. */
export function poleGeometry() {
  const { x, y } = HEAD, parts = [
    tube(at(0, -3), at(0, 5.75), 0.13, 0.09, STEEL, 14), box(-0.42, -3, -0.42, 0.42, 0.12, 0.42, CONCRETE), box(-0.2, 0.12, -0.2, 0.2, 0.16, 0.2, STEEL),
    tube(at(0, 5.55), at(x, 5.72), 0.05, 0.05, STEEL, 8), tube(at(0, 4.9), at(x * 0.7, 5.62), 0.03, 0.03, STEEL, 6),
    // Housing, its hood and the dark front that the lens sits in.
    box(x - 0.24, y - 0.2, -0.42, x + 0.24, y + 0.2, 0.36, YELLOW), box(x - 0.27, y + 0.2, -0.45, x + 0.27, y + 0.24, 0.56, PALE), box(x - 0.2, y - 0.16, 0.36, x + 0.2, y + 0.16, 0.4, DARK),
    tube(at(x, y, 0.38), at(x, y, HEAD.z + 0.06), 0.12, 0.13, DARK, 16),
    // Flash under it.
    box(x - 0.04, FLASH.y, -0.05, x + 0.04, y - 0.2, 0.05, STEEL), box(x - 0.26, FLASH.y - 0.14, -0.02, x + 0.26, FLASH.y + 0.14, FLASH.z - 0.005, DARK),
    // Cabinet with a door and its vents.
    box(-0.26, 0.9, 0.1, 0.26, 1.75, 0.42, PALE), box(-0.22, 0.95, 0.42, 0.22, 1.7, 0.435, STEEL),
  ];
  for (let i = 0; i < 5; i++) parts.push(box(-0.15, 1.5 + i * 0.03, 0.435, 0.15, 1.512 + i * 0.03, 0.442, DARK));
  // Yellow bands that make the pole seen.
  for (let i = 0; i < 3; i++) parts.push(tube(at(0, 2.1 + i * 0.5), at(0, 2.35 + i * 0.5), 0.128, 0.126, YELLOW, 14));
  return join(parts);
}

/** Two posts and the back of the board, which stands at +z. */
export function signFrameGeometry() {
  const { wide, high, foot } = SIGN, parts = [box(-wide / 2, foot, -0.03, wide / 2, foot + high, 0, STEEL)];
  for (const x of [-wide * 0.3, wide * 0.3]) parts.push(tube(at(x, -3, -0.09), at(x, foot + high - 0.1, -0.09), 0.045, 0.045, STEEL, 10));
  for (const y of [0.3, high - 0.3]) parts.push(box(-wide / 2 + 0.05, foot + y - 0.04, -0.06, wide / 2 - 0.05, foot + y + 0.04, -0.03, STEEL));
  return join(parts);
}

const chance = (n: number) => { const s = Math.sin(n * 91.7) * 43758.5453; return s - Math.floor(s); };
const painted = (width: number, height: number, paint: (draw: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

/** The limit in its red ring, and the warning in black on yellow. Rain has run down both. */
export const signTexture = () => painted(640, 896, draw => {
  draw.fillStyle = "#e9e9e2"; draw.fillRect(0, 0, 640, 896);
  draw.fillStyle = "#e8b41a"; draw.fillRect(0, 500, 640, 396);
  draw.strokeStyle = "#15171a"; draw.lineWidth = 12;
  draw.strokeRect(16, 516, 608, 364); draw.strokeRect(16, 16, 608, 468);
  draw.beginPath(); draw.arc(320, 250, 196, 0, Math.PI * 2); draw.fillStyle = "#f6f6f1"; draw.fill();
  draw.beginPath(); draw.arc(320, 250, 176, 0, Math.PI * 2); draw.strokeStyle = "#bf1420"; draw.lineWidth = 42; draw.stroke();
  draw.fillStyle = "#15171a"; draw.textAlign = "center"; draw.textBaseline = "middle";
  draw.font = "700 196px Arial, Helvetica, sans-serif"; draw.fillText(String(SPEED_LIMIT), 320, 260, 270);
  draw.font = "700 92px Arial, Helvetica, sans-serif"; draw.fillText("KAMERA", 320, 588, 560);
  draw.font = "900 150px Arial, Helvetica, sans-serif"; draw.fillText("AWAS", 320, 704, 560);
  draw.font = "700 56px Arial, Helvetica, sans-serif"; draw.fillText("DI HADAPAN", 320, 822, 560);
  for (let i = 0; i < 110; i++) {
    const x = chance(i) * 640, y = chance(i + 200) * 700, long = 60 + chance(i + 400) * 240, run = draw.createLinearGradient(0, y, 0, y + long);
    run.addColorStop(0, `rgba(70,64,52,${0.05 + 0.12 * chance(i + 600)})`); run.addColorStop(1, "rgba(70,64,52,0)");
    draw.fillStyle = run; draw.fillRect(x, y, 2 + 7 * chance(i + 800), long);
  }
  for (const [x, y] of [[40, 40], [600, 40], [40, 856], [600, 856]]) { draw.fillStyle = "#6d706d"; draw.beginPath(); draw.arc(x, y, 9, 0, Math.PI * 2); draw.fill(); }
});

/** The glass of the flash: a reflector behind ridges. */
export const flashTexture = () => painted(256, 128, draw => {
  const glow = draw.createRadialGradient(128, 64, 6, 128, 64, 140);
  glow.addColorStop(0, "#ffffff"); glow.addColorStop(0.5, "#c9d6dc"); glow.addColorStop(1, "#7d8b92");
  draw.fillStyle = glow; draw.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 8) { draw.fillStyle = "rgba(40,54,62,.35)"; draw.fillRect(x, 0, 2, 128); draw.fillStyle = "rgba(255,255,255,.4)"; draw.fillRect(x + 3, 0, 2, 128); }
  for (let y = 0; y < 128; y += 16) { draw.fillStyle = "rgba(40,54,62,.25)"; draw.fillRect(0, y, 256, 2); }
});

/** The lens: coated glass with its rings. */
export const lensTexture = () => painted(128, 128, draw => {
  draw.fillStyle = "#07090b"; draw.fillRect(0, 0, 128, 128);
  [[56, "#1b2126"], [48, "#0a0d10"], [40, "#232b3a"], [30, "#141026"], [18, "#05060a"]].forEach(([r, color]) => { draw.fillStyle = color as string; draw.beginPath(); draw.arc(64, 64, r as number, 0, Math.PI * 2); draw.fill(); });
  draw.fillStyle = "rgba(170,190,255,.55)"; draw.beginPath(); draw.ellipse(48, 44, 11, 6, -0.7, 0, Math.PI * 2); draw.fill();
  draw.fillStyle = "rgba(190,120,220,.35)"; draw.beginPath(); draw.ellipse(80, 82, 7, 4, -0.7, 0, Math.PI * 2); draw.fill();
});
