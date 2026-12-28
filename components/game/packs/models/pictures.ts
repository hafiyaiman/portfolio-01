import { CanvasTexture, SRGBColorSpace, type Texture } from "three";
import { ENAMEL_AREA, STEEL_AREA } from "./tiffin.ts";

type Draw = CanvasRenderingContext2D;
/** The same picture at every visit. */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function picture(width: number, height: number, paint: (draw: Draw) => void, color = true) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A bunga raya with five petals, as painted with a soft brush. */
function flower(draw: Draw, x: number, y: number, size: number, turn: number, petal: string, vein: string, heart: string) {
  draw.save();
  draw.translate(x, y); draw.rotate(turn); draw.scale(size, size);
  for (let i = 0; i < 5; i++) {
    draw.rotate((Math.PI * 2) / 5);
    draw.fillStyle = petal; draw.strokeStyle = vein; draw.lineWidth = 0.035;
    draw.beginPath();
    draw.moveTo(0, 0);
    draw.bezierCurveTo(-0.62, -0.25, -0.58, -0.92, -0.2, -0.95);
    draw.quadraticCurveTo(-0.08, -1.04, 0.02, -0.94);
    draw.quadraticCurveTo(0.14, -1.05, 0.26, -0.92);
    draw.bezierCurveTo(0.6, -0.86, 0.5, -0.22, 0, 0);
    draw.fill(); draw.stroke();
    for (const bend of [-0.24, 0, 0.24]) {
      draw.beginPath(); draw.moveTo(0, -0.12); draw.quadraticCurveTo(bend * 0.5, -0.4, bend, -0.72); draw.stroke();
    }
  }
  draw.strokeStyle = heart; draw.lineWidth = 0.09; draw.lineCap = "round";
  draw.beginPath(); draw.moveTo(0, 0); draw.quadraticCurveTo(0.18, -0.3, 0.42, -0.5); draw.stroke();
  draw.fillStyle = heart;
  for (let i = 0; i < 6; i++) { draw.beginPath(); draw.arc(0.3 + 0.05 * i, -0.45 - 0.03 * i + 0.07 * (i % 2), 0.045, 0, 7); draw.fill(); }
  draw.restore();
}
function leaf(draw: Draw, x: number, y: number, long: number, turn: number, fill: string, vein: string) {
  draw.save();
  draw.translate(x, y); draw.rotate(turn); draw.scale(long, long);
  draw.fillStyle = fill; draw.strokeStyle = vein; draw.lineWidth = 0.03;
  draw.beginPath(); draw.moveTo(0, 0); draw.quadraticCurveTo(0.42, -0.42, 1, 0); draw.quadraticCurveTo(0.42, 0.42, 0, 0); draw.fill(); draw.stroke();
  draw.beginPath(); draw.moveTo(0, 0); draw.lineTo(0.92, 0);
  for (const at of [0.25, 0.45, 0.65]) for (const s of [-1, 1]) { draw.moveTo(at, 0); draw.lineTo(at + 0.14, s * 0.15); }
  draw.stroke();
  draw.restore();
}

const WIDE = 2048, HIGH = 256;
const steelTo = Math.round((STEEL_AREA[1] + ENAMEL_AREA[0]) / 2 * WIDE), enamelFrom = ENAMEL_AREA[0] * WIDE;
/** A tin is 1.26 m round and 0.128 m high, so that its picture is drawn this much narrower. ROUND is its length before that. */
const NARROWER = ((WIDE - enamelFrom) / 1.26) / (HIGH / 0.128), ROUND = (WIDE - enamelFrom) / NARROWER;
const onTin = (draw: Draw) => { draw.translate(enamelFrom, 0); draw.scale(NARROWER, 1); };

/** Brushed steel, and red enamel with flowers that meet round the tin. Some of it has chipped off. */
export function tiffinPictures(): { map: Texture; surface: Texture } {
  const chips = (random: () => number) => Array.from({ length: 16 }, () => ({ x: random() * ROUND, y: random() < 0.6 ? (random() < 0.5 ? 4 : HIGH - 4) : random() * HIGH, r: 2 + random() * random() * 11 }));
  const spot = (draw: Draw, { x, y, r }: { x: number; y: number; r: number }, by = 1) => {
    draw.beginPath();
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, away = r * by * (0.7 + 0.45 * Math.abs(Math.sin(i * 2.7 + x))); draw.lineTo(x + Math.cos(a) * away * 1.3, y + Math.sin(a) * away); }
    draw.fill();
  };
  const map = picture(WIDE, HIGH, draw => {
    const random = dice(77);
    draw.fillStyle = "#c9cdcc"; draw.fillRect(0, 0, steelTo, HIGH);
    for (let y = 0; y < HIGH; y++) { draw.fillStyle = random() < 0.5 ? `rgba(255,255,255,${random() * 0.22})` : `rgba(60,66,68,${random() * 0.2})`; draw.fillRect(0, y, steelTo, 1); }
    draw.save();
    draw.beginPath(); draw.rect(steelTo, 0, WIDE, HIGH); draw.clip();
    draw.fillStyle = "#d3202a"; draw.fillRect(steelTo, 0, WIDE, HIGH);
    // Rings of cream at both edges, as on old enamel, which also stand out from a grey road.
    draw.fillStyle = "#f6ead0";
    for (const [y, high] of [[0, 16], [HIGH - 16, 16]]) draw.fillRect(steelTo, y, WIDE, high);
    onTin(draw);
    const span = ROUND / 8;
    for (let i = -1; i <= 8; i++) {
      const x = (i + 0.5) * span;
      for (const [turn, long, up] of [[0.35, 92, 6], [2.7, 92, 4], [-0.5, 78, -8], [3.7, 78, -6]]) leaf(draw, x + Math.cos(turn) * 26, HIGH / 2 + up, long, turn, "#1f7a4a", "#f6ead0");
      flower(draw, x, HIGH / 2, 84, i % 2 ? 0.3 : -0.4, i % 2 ? "#ffc229" : "#fbf1dc", i % 2 ? "#a85a08" : "#c98a92", i % 2 ? "#9c1220" : "#ffc229");
      const between = x + span / 2;
      flower(draw, between, HIGH * 0.33, 32, 0.8, "#fbf1dc", "#c98a92", "#ffc229");
      flower(draw, between - 14, HIGH * 0.7, 25, 0.2, "#ffc229", "#a85a08", "#9c1220");
    }
    for (const chip of chips(dice(5))) { draw.fillStyle = "#d8cdb0"; spot(draw, chip, 1.35); draw.fillStyle = "#2d2a28"; spot(draw, chip); }
    draw.restore();
  });
  // Green is how rough it is, and blue how much of a metal.
  const surface = picture(WIDE, HIGH, draw => {
    const random = dice(77);
    for (let y = 0; y < HIGH; y++) { draw.fillStyle = `rgb(0,${74 + random() * 34},225)`; draw.fillRect(0, y, steelTo, 1); }
    draw.fillStyle = "rgb(0,46,0)"; draw.fillRect(steelTo, 0, WIDE, HIGH);
    draw.fillStyle = "rgb(0,190,60)";
    onTin(draw);
    for (const chip of chips(dice(5))) spot(draw, chip);
  }, false);
  return { map, surface };
}

/** One panel of the umbrella: batik with a row of bamboo shoots (pucuk rebung) along its edge and flowers above. Below is the top of the umbrella. */
export function batikPicture(): Texture {
  const SIZE = 1024;
  return picture(SIZE, SIZE, draw => {
    const random = dice(41), cream = "#f1dfb8", dark = "#5a1420";
    draw.fillStyle = "#8e1f2f"; draw.fillRect(0, 0, SIZE, SIZE);
    // The dye runs into the cloth unevenly.
    for (let i = 0; i < 260; i++) {
      const x = random() * SIZE, y = random() * SIZE, r = 30 + random() * 90, blot = draw.createRadialGradient(x, y, 0, x, y, r);
      blot.addColorStop(0, random() < 0.5 ? "rgba(60,8,18,.13)" : "rgba(214,90,60,.1)"); blot.addColorStop(1, "rgba(0,0,0,0)");
      draw.fillStyle = blot; draw.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (const [x, y, size, turn] of [[512, 560, 92, 0.2], [330, 420, 66, 1.1], [690, 415, 66, -0.7], [512, 770, 46, 0.9], [170, 470, 50, 0.4], [860, 480, 50, 2.0], [512, 330, 58, -0.3]]) {
      for (const by of [0.4, 2.3, 4.2]) leaf(draw, x + Math.cos(turn + by) * size * 0.6, y + Math.sin(turn + by) * size * 0.6, size * 1.15, turn + by, "#1f5a4c", cream);
      flower(draw, x, y, size, turn, size > 60 ? "#e39a2e" : cream, dark, size > 60 ? cream : "#c8502d");
    }
    // Dots of wax fill the ground.
    draw.fillStyle = "rgba(241,223,184,.75)";
    for (let i = 0; i < 420; i++) { draw.beginPath(); draw.arc(random() * SIZE, 260 + random() * 760, 2 + random() * 2.5, 0, 7); draw.fill(); }
    draw.fillStyle = "#123c49"; draw.fillRect(0, 0, SIZE, 250);
    draw.fillStyle = cream; draw.fillRect(0, 0, SIZE, 14); draw.fillRect(0, 26, SIZE, 6); draw.fillRect(0, 238, SIZE, 14);
    const SHOOTS = 8, wide = SIZE / SHOOTS;
    for (let i = 0; i < SHOOTS; i++) {
      const x = (i + 0.5) * wide;
      const shoot = (half: number, tip: number, fill: string) => { draw.fillStyle = fill; draw.beginPath(); draw.moveTo(x - half, 40); draw.quadraticCurveTo(x - half * 0.7, tip * 0.7, x, tip); draw.quadraticCurveTo(x + half * 0.7, tip * 0.7, x + half, 40); draw.fill(); };
      shoot(56, 226, cream); shoot(48, 208, "#8e1f2f"); shoot(32, 172, "#e39a2e"); shoot(22, 142, "#123c49");
      flower(draw, x, 66, 15, i, cream, dark, "#c8502d");
      flower(draw, x + wide / 2, 196, 21, i * 0.7, "#e39a2e", dark, cream);
    }
    // Where the wax cracked, the last dye left fine dark lines.
    draw.lineCap = "round";
    for (let i = 0; i < 90; i++) {
      let x = random() * SIZE, y = random() * SIZE, way = random() * 7;
      draw.strokeStyle = `rgba(50,8,14,${0.15 + random() * 0.3})`; draw.lineWidth = 0.8 + random() * 1.4;
      draw.beginPath(); draw.moveTo(x, y);
      for (let k = 0; k < 7; k++) { way += (random() - 0.5) * 0.9; x += Math.cos(way) * 22; y += Math.sin(way) * 22; draw.lineTo(x, y); }
      draw.stroke();
    }
    // The threads of the cloth.
    for (let i = 0; i < SIZE; i += 3) { draw.fillStyle = i % 2 ? "rgba(255,240,210,.05)" : "rgba(20,0,5,.07)"; draw.fillRect(i, 0, 1, SIZE); draw.fillRect(0, i, SIZE, 1); }
  });
}

/** Warm light round a pack: a soft glow with rays, some longer than others. */
export function lightPicture(): Texture {
  const SIZE = 256, HALF = SIZE / 2;
  return picture(SIZE, SIZE, draw => {
    const random = dice(23), image = draw.createImageData(SIZE, SIZE);
    const rays = Array.from({ length: 14 }, (_, i) => ({ at: (i + random() * 0.6) / 14 * Math.PI * 2, long: 0.62 + random() * 0.36, thin: 90 + random() * 160 }));
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const dx = (x + 0.5 - HALF) / HALF, dy = (y + 0.5 - HALF) / HALF, away = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
      const soft = Math.max(0, 1 - away) ** 1.7;
      const ray = rays.reduce((sum, { at, long, thin }) => sum + Math.max(0, Math.cos(angle - at)) ** thin * Math.max(0, 1 - away / long) ** 0.8, 0);
      const alpha = Math.min(1, soft * 0.95 + ray * 0.5 * Math.min(1, away * 4)), pale = Math.max(0, 1 - away * 2.2);
      image.data.set([255, 196 + 50 * pale, 46 + 150 * pale, 255 * alpha], (y * SIZE + x) * 4);
    }
    draw.putImageData(image, 0, 0);
  });
}
