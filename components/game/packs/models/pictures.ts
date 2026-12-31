import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { HUSK_AREA, SPIKE_AREA, STEM_AREA } from "./durian.ts";
import { BOARD_AREA, HAT_AREA, PLATE_AREA, SACK_AREA, SHIRT_AREA, STRAW_AREA, TROUSERS_AREA } from "./dummy.ts";
import { FUR_AREA, PALE_AREA, SKIN_AREA } from "./monkey.ts";
import type { Area } from "./shapes.ts";
import { PACK } from "../packRules.ts";
import { SPILL_WIDE } from "./spill.ts";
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

/** The coat of a macaque, hair by hair: brown and olive on its back, pale on its belly, and next to it bare skin. */
export function furPicture(): Texture {
  const SIZE = 1024;
  return picture(SIZE, SIZE, draw => {
    const random = dice(61), coat = ([u0, u1]: Area, ground: string, hairs: string[], many: number) => {
      const from = u0 * SIZE - 5, wide = (u1 - u0) * SIZE + 10;
      draw.save();
      draw.beginPath(); draw.rect(from, 0, wide, SIZE); draw.clip();
      draw.fillStyle = ground; draw.fillRect(from, 0, wide, SIZE);
      // Darker and lighter tufts first, then single hairs that all lie about the same way.
      for (let i = 0; i < 150; i++) {
        const x = from + random() * wide, y = random() * SIZE, r = 20 + random() * 50, blot = draw.createRadialGradient(x, y, 0, x, y, r);
        blot.addColorStop(0, random() < 0.55 ? "rgba(30,18,8,.2)" : "rgba(235,205,150,.13)"); blot.addColorStop(1, "rgba(0,0,0,0)");
        draw.fillStyle = blot; draw.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      for (let i = 0; i < many; i++) {
        const x = from + random() * wide, y = random() * SIZE, long = 16 + random() * 30, lean = (random() - 0.5) * 14 + 5 * Math.sin(y * 0.02 + x * 0.013);
        draw.strokeStyle = hairs[Math.floor(random() * hairs.length)]; draw.globalAlpha = 0.25 + random() * 0.5; draw.lineWidth = 0.8 + random() * 1.5;
        draw.beginPath(); draw.moveTo(x, y); draw.quadraticCurveTo(x + lean * 0.3, y + long * 0.5, x + lean, y + long); draw.stroke();
      }
      draw.restore();
    };
    coat(FUR_AREA, "#7a5f3f", ["#3c2a18", "#54402a", "#9a7a4e", "#b8955f", "#d2b27c", "#6b5a38"], 15000);
    coat(PALE_AREA, "#c2b39a", ["#e9dfca", "#f3ecdb", "#a08d70", "#8a775c", "#d8c8a8"], 5200);
    const from = SKIN_AREA[0] * SIZE - 8, wide = SIZE - from;
    draw.fillStyle = "#c98f7c"; draw.fillRect(from, 0, wide, SIZE);
    for (let i = 0; i < 900; i++) { draw.fillStyle = random() < 0.5 ? "rgba(120,60,48,.14)" : "rgba(246,206,186,.14)"; draw.beginPath(); draw.arc(from + random() * wide, random() * SIZE, 2 + random() * 9, 0, 7); draw.fill(); }
    draw.lineWidth = 1.4;
    for (let i = 0; i < 90; i++) { const x = from + random() * wide, y = random() * SIZE; draw.strokeStyle = "rgba(92,44,36,.35)"; draw.beginPath(); draw.moveTo(x, y); draw.quadraticCurveTo(x + 14, y + (random() - 0.5) * 12, x + 26 + random() * 20, y + (random() - 0.5) * 10); draw.stroke(); }
  });
}

/** Spilled teh tarik from above: a pool with a ragged edge, splashes round it, and foam that has drifted together. `surface` is how rough it is, in green, and its relief, in red. */
export function teaPictures(): { map: Texture; surface: Texture } {
  const SIZE = 1024, HALF = SIZE / 2, POOL = HALF * PACK.spillWide / SPILL_WIDE;
  const edge = (angle: number) => POOL * (0.93 + 0.05 * Math.sin(angle * 3 + 1) + 0.035 * Math.sin(angle * 7 + 2.4) + 0.025 * Math.sin(angle * 13));
  const pool = (draw: Draw, by: number) => { draw.beginPath(); for (let i = 0; i <= 160; i++) { const a = i / 160 * Math.PI * 2, r = edge(a) * by; draw.lineTo(HALF + Math.cos(a) * r, HALF + Math.sin(a) * r); } draw.closePath(); };
  const random = dice(97);
  const drops = Array.from({ length: 46 }, () => ({ a: random() * Math.PI * 2, out: 1.0 + random() * random() * 0.2, r: 4 + random() * random() * 24, long: 1 + random() * 1.4 }));
  // Foam drifts together in patches, most of them along the edge.
  const patches = Array.from({ length: 17 }, (_, i) => ({ a: i * 2.4 + random(), out: i < 11 ? 0.72 + random() * 0.16 : random() * 0.55, wide: 0.1 + random() * 0.3, deep: 14 + random() * 30 }));
  const foam = patches.flatMap(({ a, out, wide, deep }) => Array.from({ length: 20 + Math.round(wide * 120) }, () => {
    const angle = a + (random() + random() - 1) * wide / Math.max(0.3, out), r = edge(angle) * out + (random() + random() - 1) * deep;
    return { x: HALF + Math.cos(angle) * r, y: HALF + Math.sin(angle) * r, r: 2 + random() ** 3 * 14 };
  }));
  const splash = (draw: Draw, fill: string) => {
    draw.fillStyle = fill;
    for (const { a, out, r, long } of drops) {
      const away = edge(a) * out; draw.beginPath(); draw.ellipse(HALF + Math.cos(a) * away, HALF + Math.sin(a) * away, r * long, r, a, 0, 7); draw.fill();
    }
  };
  const map = picture(SIZE, SIZE, draw => {
    splash(draw, "rgba(98,58,20,.92)");
    // Thin at the edge, where the road shows through, and milky where it is deep.
    pool(draw, 1); draw.fillStyle = "rgba(62,34,10,.86)"; draw.fill();
    pool(draw, 0.965); draw.fillStyle = "rgba(110,66,22,.96)"; draw.fill();
    draw.save(); pool(draw, 0.965); draw.clip();
    const deep = draw.createRadialGradient(HALF * 0.9, HALF * 1.05, POOL * 0.1, HALF, HALF, POOL);
    deep.addColorStop(0, "rgba(158,102,42,1)"); deep.addColorStop(0.6, "rgba(136,84,32,.85)"); deep.addColorStop(1, "rgba(110,66,22,0)");
    draw.fillStyle = deep; draw.fillRect(0, 0, SIZE, SIZE);
    // Condensed milk that has not mixed yet.
    draw.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const start = random() * 6.3, r = POOL * (0.15 + random() * 0.7); draw.strokeStyle = `rgba(200,154,90,${0.08 + random() * 0.18})`; draw.lineWidth = 3 + random() * 15;
      draw.beginPath(); for (let k = 0; k <= 14; k++) { const a = start + k * 0.1, away = r + k * 4 + Math.sin(k * 0.7 + i) * 9; draw.lineTo(HALF + Math.cos(a) * away, HALF + Math.sin(a) * away); } draw.stroke();
    }
    draw.restore();
    for (const { x, y, r } of foam) {
      draw.fillStyle = "rgba(222,194,146,.6)"; draw.beginPath(); draw.arc(x, y, r, 0, 7); draw.fill();
      if (r > 4) { draw.strokeStyle = "rgba(100,62,24,.7)"; draw.lineWidth = 1.3; draw.stroke(); draw.fillStyle = "rgba(255,253,244,.95)"; draw.beginPath(); draw.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, 7); draw.fill(); }
    }
  });
  const surface = picture(SIZE, SIZE, draw => {
    draw.fillStyle = "rgb(60,26,0)"; draw.fillRect(0, 0, SIZE, SIZE);
    for (const { x, y, r } of foam) { draw.fillStyle = "rgb(150,120,0)"; draw.beginPath(); draw.arc(x, y, r, 0, 7); draw.fill(); if (r > 4) { draw.fillStyle = "rgb(210,90,0)"; draw.beginPath(); draw.arc(x, y, r * 0.55, 0, 7); draw.fill(); } }
  }, false);
  return { map, surface };
}

/** A ribbed glass above, and tea with foam on it below. */
export function glassPicture(): Texture {
  const WIDTH = 512, HEIGHT = 512;
  return picture(WIDTH, HEIGHT, draw => {
    const random = dice(19);
    for (let i = 0; i < 16; i++) {
      const x = i / 16 * WIDTH, wide = WIDTH / 16, rib = draw.createLinearGradient(x, 0, x + wide, 0);
      rib.addColorStop(0, "rgba(120,150,150,.85)"); rib.addColorStop(0.18, "rgba(240,252,250,.9)"); rib.addColorStop(0.4, "rgba(190,214,212,.42)"); rib.addColorStop(0.85, "rgba(170,196,194,.42)"); rib.addColorStop(1, "rgba(105,135,134,.85)");
      draw.fillStyle = rib; draw.fillRect(x, 0, wide + 1, HEIGHT / 2);
    }
    // Tea has dried in runs on the glass.
    for (let i = 0; i < 44; i++) { draw.fillStyle = `rgba(178,112,62,${0.2 + random() * 0.4})`; draw.beginPath(); draw.ellipse(random() * WIDTH, random() * HEIGHT / 2, 5 + random() * 12, 14 + random() * 44, 0, 0, 7); draw.fill(); }
    draw.fillStyle = "#c08550"; draw.fillRect(0, HEIGHT / 2, WIDTH, HEIGHT / 2);
    for (let i = 0; i < 240; i++) { draw.fillStyle = random() < 0.4 ? "rgba(250,234,206,.8)" : "rgba(146,88,46,.3)"; draw.beginPath(); draw.arc(random() * WIDTH, HEIGHT / 2 + 8 + random() * HEIGHT / 2, 2 + random() * 9, 0, 7); draw.fill(); }
  });
}

/** One puff of mist: soft at its edge, with thicker and thinner places. */
export function puffPicture(): Texture {
  const SIZE = 256;
  return picture(SIZE, SIZE, draw => {
    const random = dice(29);
    for (let i = 0; i < 130; i++) {
      const a = random() * 6.3, away = random() ** 0.7 * SIZE * 0.27, x = SIZE / 2 + Math.cos(a) * away, y = SIZE / 2 + Math.sin(a) * away, r = 18 + random() * 40, puff = draw.createRadialGradient(x, y, 0, x, y, r);
      puff.addColorStop(0, "rgba(255,255,255,.11)"); puff.addColorStop(0.5, "rgba(255,255,255,.05)"); puff.addColorStop(1, "rgba(255,255,255,0)");
      draw.fillStyle = puff; draw.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }, false);
}

/** The husk of a ripe durian: green that turns brown, spikes that are dry at their tips, and next to them the bark of the stem. */
export function durianPicture(): Texture {
  const SIZE = 1024;
  return picture(SIZE, SIZE, draw => {
    const random = dice(83), blots = (from: number, wide: number, many: number, colors: string[], most: number) => {
      for (let i = 0; i < many; i++) {
        const x = from + random() * wide, y = random() * SIZE, r = 6 + random() * random() * most, blot = draw.createRadialGradient(x, y, 0, x, y, r);
        blot.addColorStop(0, colors[Math.floor(random() * colors.length)]); blot.addColorStop(1, "rgba(0,0,0,0)");
        draw.fillStyle = blot; draw.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    };
    const span = ([u0, u1]: Area) => [u0 * SIZE - 8, (u1 - u0) * SIZE + 16];
    const within = (area: Area, paint: (from: number, wide: number) => void) => { const [from, wide] = span(area); draw.save(); draw.beginPath(); draw.rect(from, 0, wide, SIZE); draw.clip(); paint(from, wide); draw.restore(); };
    within(HUSK_AREA, (from, wide) => {
      draw.fillStyle = "#4d5326"; draw.fillRect(from, 0, wide, SIZE);
      blots(from, wide, 420, ["rgba(28,30,10,.4)", "rgba(112,108,44,.35)", "rgba(110,74,30,.35)"], 60);
    });
    within(SPIKE_AREA, (from, wide) => {
      // The tip is at the top.
      const long = draw.createLinearGradient(0, SIZE, 0, 0);
      for (const [at, color] of [[0, "#3e431d"], [0.3, "#6f7431"], [0.62, "#99923f"], [0.85, "#a27a3a"], [1, "#6b4520"]] as const) long.addColorStop(at, color);
      draw.fillStyle = long; draw.fillRect(from, 0, wide, SIZE);
      blots(from, wide, 160, ["rgba(40,42,14,.3)", "rgba(178,166,82,.3)", "rgba(120,72,28,.3)"], 70);
      // Its fibres run to the tip.
      for (let i = 0; i < 700; i++) { const x = from + random() * wide, y = random() * SIZE; draw.strokeStyle = random() < 0.5 ? "rgba(34,34,10,.3)" : "rgba(212,198,120,.25)"; draw.lineWidth = 0.8 + random() * 1.6; draw.beginPath(); draw.moveTo(x, y); draw.lineTo(x + (random() - 0.5) * 8, y + 40 + random() * 130); draw.stroke(); }
    });
    within(STEM_AREA, (from, wide) => {
      draw.fillStyle = "#6f5434"; draw.fillRect(from, 0, wide, SIZE);
      blots(from, wide, 140, ["rgba(44,30,14,.4)", "rgba(168,140,96,.4)"], 34);
      for (let i = 0; i < 220; i++) { const y = random() * SIZE; draw.strokeStyle = "rgba(40,26,12,.4)"; draw.lineWidth = 1 + random() * 2; draw.beginPath(); draw.moveTo(from + random() * wide, y); draw.lineTo(from + random() * wide, y + (random() - 0.5) * 16); draw.stroke(); }
    });
  });
}

/** All of the straw dummy: old boards, straw, a sack with a painted face, a checked shirt, patched trousers, a woven hat and the red L of a learner. */
export function dummyPicture(): Texture {
  const SIZE = 2048;
  return picture(SIZE, SIZE, draw => {
    const random = dice(97), any = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    /** Paints one area and a little round it. Its corner is the lower left one, as on the model. */
    const within = ([u0, u1, v0, v1]: Area, paint: (wide: number, high: number) => void) => {
      const wide = (u1 - u0) * SIZE, high = (v1 - v0) * SIZE;
      draw.save();
      draw.translate(u0 * SIZE, (1 - v1) * SIZE);
      draw.beginPath(); draw.rect(-6, -6, wide + 12, high + 12); draw.clip();
      paint(wide, high);
      draw.restore();
    };
    const stains = (wide: number, high: number, many: number, colors: string[], most: number) => {
      for (let i = 0; i < many; i++) {
        const x = random() * wide, y = random() * high, r = 10 + random() * most, blot = draw.createRadialGradient(x, y, 0, x, y, r);
        blot.addColorStop(0, any(colors)); blot.addColorStop(1, "rgba(0,0,0,0)");
        draw.fillStyle = blot; draw.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    };
    /** Threads of a cloth, over and under. */
    const threads = (wide: number, high: number, step: number, light: string, dark: string) => {
      for (let y = 0; y < high; y += step) { draw.fillStyle = (y / step) % 2 < 1 ? light : dark; draw.fillRect(-6, y, wide + 12, step / 2); }
      for (let x = 0; x < wide; x += step) { draw.fillStyle = (x / step) % 2 < 1 ? light : dark; draw.fillRect(x, -6, step / 2, high + 12); }
    };
    const stitches = (x0: number, y0: number, x1: number, y1: number, color: string) => {
      draw.strokeStyle = color; draw.lineWidth = 4; draw.lineCap = "round"; draw.setLineDash([11, 10]);
      draw.beginPath(); draw.moveTo(x0, y0); draw.lineTo(x1, y1); draw.stroke(); draw.setLineDash([]);
    };

    within(BOARD_AREA, (wide, high) => {
      // Five boards side by side, grey where the weather was at them.
      for (let i = 0; i < 5; i++) {
        const from = wide / 5 * i, w = wide / 5;
        draw.fillStyle = ["#8d7355", "#7a6349", "#9a8163", "#846a4c", "#74624f"][i]; draw.fillRect(from - 1, -6, w + 2, high + 12);
        for (let k = 0; k < 260; k++) {
          const x = from + random() * w, bend = (random() - 0.5) * 7, y = random() * high, long = 120 + random() * 700;
          draw.strokeStyle = any(["rgba(48,32,18,.32)", "rgba(66,46,28,.28)", "rgba(196,170,132,.25)", "rgba(150,146,136,.25)"]); draw.lineWidth = 0.7 + random() * 2.2;
          draw.beginPath(); draw.moveTo(x, y); draw.bezierCurveTo(x + bend, y + long * 0.3, x - bend, y + long * 0.7, x, y + long); draw.stroke();
        }
        for (let k = 0; k < 4; k++) {
          const x = from + w * (0.25 + 0.5 * random()), y = random() * high;
          for (let ring = 5; ring > 0; ring--) { draw.fillStyle = ring % 2 ? "rgba(52,32,16,.45)" : "rgba(120,86,54,.5)"; draw.beginPath(); draw.ellipse(x, y, ring * 2.6, ring * 5, 0, 0, 7); draw.fill(); }
        }
        // Nails with a trace of rust.
        for (const y of [26, high - 26]) for (const x of [0.28, 0.72]) {
          draw.fillStyle = "rgba(116,56,22,.4)"; draw.fillRect(from + w * x - 3, y, 6, 46);
          draw.fillStyle = "#3b332d"; draw.beginPath(); draw.arc(from + w * x, y, 6, 0, 7); draw.fill();
          draw.fillStyle = "rgba(220,210,196,.5)"; draw.beginPath(); draw.arc(from + w * x - 2, y - 2, 2, 0, 7); draw.fill();
        }
      }
      stains(wide, high, 90, ["rgba(40,28,18,.25)", "rgba(178,172,158,.2)", "rgba(74,88,52,.16)"], 90);
    });
    within(STRAW_AREA, (wide, high) => {
      draw.fillStyle = "#c79f4a"; draw.fillRect(-6, -6, wide + 12, high + 12);
      for (let i = 0; i < 1500; i++) {
        const x = random() * wide, y = random() * high - 80;
        draw.strokeStyle = any(["#e9cd7c", "#f3dfa0", "#a87b2c", "#8a6526", "#d6b25c", "#b9a05a"]); draw.globalAlpha = 0.7; draw.lineWidth = 1.5 + random() * 3.5;
        draw.beginPath(); draw.moveTo(x, y); draw.lineTo(x + (random() - 0.5) * 16, y + 90 + random() * 260); draw.stroke();
      }
    });
    within(SACK_AREA, (wide, high) => {
      draw.fillStyle = "#b99a6b"; draw.fillRect(-6, -6, wide + 12, high + 12);
      threads(wide, high, 8, "rgba(236,214,170,.3)", "rgba(74,50,24,.3)");
      stains(wide, high, 26, ["rgba(70,44,20,.28)", "rgba(240,220,180,.2)"], 80);
      // Two buttons, a patch for a nose and a mouth sewn with thick thread.
      const mid = wide / 2;
      for (const s of [-1, 1]) {
        const x = mid + s * 44, y = high * 0.45;
        draw.fillStyle = s < 0 ? "#1f2a30" : "#6e2320"; draw.beginPath(); draw.arc(x, y, 21, 0, 7); draw.fill();
        draw.strokeStyle = "rgba(240,232,214,.55)"; draw.lineWidth = 3; draw.beginPath(); draw.arc(x, y, 15, 3.4, 5.2); draw.stroke();
        draw.fillStyle = "#d8c9a4"; for (const [a, b] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { draw.beginPath(); draw.arc(x + a, y + b, 2.8, 0, 7); draw.fill(); }
      }
      draw.fillStyle = "#a8452c"; draw.beginPath(); draw.moveTo(mid, high * 0.5); draw.lineTo(mid + 17, high * 0.62); draw.lineTo(mid - 17, high * 0.62); draw.fill();
      draw.strokeStyle = "#33211a"; draw.lineWidth = 6; draw.lineCap = "round";
      draw.beginPath(); draw.moveTo(mid - 62, high * 0.68); draw.quadraticCurveTo(mid, high * 0.84, mid + 62, high * 0.68); draw.stroke();
      draw.lineWidth = 4.5;
      for (let i = -3; i <= 3; i++) { const x = mid + i * 18, y = high * (0.76 - 0.0085 * i * i); draw.beginPath(); draw.moveTo(x, y - 13); draw.lineTo(x, y + 13); draw.stroke(); }
      stitches(4, high * 0.12, 4, high, "#5a3d20");
    });
    within(SHIRT_AREA, (wide, high) => {
      // Red and blue checks that the sun has bleached.
      draw.fillStyle = "#c9b79c"; draw.fillRect(-6, -6, wide + 12, high + 12);
      const check = wide / 8;
      for (let i = 0; i < 12; i++) {
        for (const [at, w, color] of [[0, 0.46, "rgba(150,42,38,.62)"], [0.6, 0.12, "rgba(32,58,88,.62)"], [0.8, 0.05, "rgba(244,232,204,.8)"]] as const) {
          draw.fillStyle = color;
          if (i < 8) draw.fillRect((i + at) * check, -6, w * check, high + 12);
          draw.fillRect(-6, (i + at) * check, wide + 12, w * check);
        }
      }
      threads(wide, high, 6, "rgba(255,240,214,.13)", "rgba(30,12,8,.16)");
      stains(wide, high, 60, ["rgba(236,216,180,.24)", "rgba(70,48,28,.26)"], 130);
      for (const [x, y, w, h, color] of [[90, 560, 150, 130, "#3f5d5a"], [470, 250, 130, 150, "#c08a34"], [560, 690, 120, 120, "#6b4a63"]] as const) {
        draw.save(); draw.translate(x, y); draw.rotate((x % 7 - 3) * 0.03);
        draw.fillStyle = color; draw.fillRect(0, 0, w, h);
        draw.save(); draw.beginPath(); draw.rect(0, 0, w, h); draw.clip(); threads(w, h, 6, "rgba(255,255,255,.12)", "rgba(0,0,0,.18)"); draw.restore();
        for (const [a, b, c, d] of [[7, 7, w - 7, 7], [w - 7, 7, w - 7, h - 7], [w - 7, h - 7, 7, h - 7], [7, h - 7, 7, 7]]) stitches(a, b, c, d, "#efe2c0");
        draw.restore();
      }
    });
    within(TROUSERS_AREA, (wide, high) => {
      draw.fillStyle = "#4a5c70"; draw.fillRect(-6, -6, wide + 12, high + 12);
      // Twill runs aslant.
      for (let i = -high; i < wide; i += 7) { draw.strokeStyle = "rgba(196,208,216,.2)"; draw.lineWidth = 2; draw.beginPath(); draw.moveTo(i, high); draw.lineTo(i + high, 0); draw.stroke(); }
      stains(wide, high, 70, ["rgba(176,190,200,.24)", "rgba(24,30,40,.3)", "rgba(104,78,46,.3)"], 120);
      draw.fillStyle = "#8a6f4a"; draw.fillRect(300, 420, 170, 150); draw.save(); draw.beginPath(); draw.rect(300, 420, 170, 150); draw.clip(); draw.translate(300, 420); threads(170, 150, 6, "rgba(255,240,210,.16)", "rgba(20,10,0,.22)"); draw.restore();
      for (const [a, b, c, d] of [[308, 428, 462, 428], [462, 428, 462, 562], [462, 562, 308, 562], [308, 562, 308, 428]]) stitches(a, b, c, d, "#e3d3a8");
    });
    within(HAT_AREA, (wide, high) => {
      // Strips of leaf, one over the other, from the edge to the tip.
      draw.fillStyle = "#b8944e"; draw.fillRect(-6, -6, wide + 12, high + 12);
      const across = 20, up = 26, w = wide / across, h = high / up;
      for (let i = 0; i < across; i++) for (let k = 0; k < up; k++) {
        const over = (i + k) % 2 === 0, x = i * w, y = k * h, shade = over ? draw.createLinearGradient(x, y, x + w, y) : draw.createLinearGradient(x, y, x, y + h);
        const [edge, middle] = any([["#8c6a30", "#d8b66e"], ["#7e6230", "#c9a65c"], ["#947440", "#e2c684"]] as const);
        for (const [at, color] of [[0, edge], [0.5, middle], [1, edge]] as const) shade.addColorStop(at, color);
        draw.fillStyle = shade; draw.fillRect(x, y, w + 1, h + 1);
      }
      stains(wide, high, 50, ["rgba(64,42,16,.26)", "rgba(244,226,176,.18)"], 90);
      // Bound with rattan at its edge, and with red thread farther up.
      for (const [y, color] of [[high - 20, "#5c4120"], [high * 0.62, "#8f2f26"], [high * 0.58, "#8f2f26"]] as const) { draw.fillStyle = color; draw.fillRect(-6, y, wide + 12, y > high - 30 ? 26 : 12); for (let x = 0; x < wide; x += 13) { draw.fillStyle = "rgba(255,230,180,.3)"; draw.fillRect(x, y, 4, y > high - 30 ? 26 : 12); } }
    });
    within(PLATE_AREA, (wide, high) => {
      draw.fillStyle = "#ece6d6"; draw.fillRect(-6, -6, wide + 12, high + 12);
      stains(wide, high, 30, ["rgba(120,96,60,.2)", "rgba(255,255,255,.3)"], 90);
      draw.fillStyle = "#b3241f"; draw.fillRect(wide * 0.27, high * 0.14, wide * 0.17, high * 0.72); draw.fillRect(wide * 0.27, high * 0.7, wide * 0.5, high * 0.16);
      // Rust where the paint came off.
      for (let i = 0; i < 260; i++) { const edge = random() < 0.6, x = random() * wide, y = edge ? any([random() * 22, high - random() * 22]) : random() * high; draw.fillStyle = any(["#7b4322", "#8f5a30", "#5b3a26"]); draw.globalAlpha = 0.7; draw.beginPath(); draw.arc(x, y, random() * (edge ? 9 : 3.5), 0, 7); draw.fill(); }
    });
  });
}

/** Metres of road that the picture of the mark covers before it begins again. */
export const MARK_LONG = 10;
/** The mark of a durian on the asphalt: worn yellow road paint with a row of spikes along both edges, and durians between them. */
export function markPicture(): Texture {
  const WIDTH = 512, HEIGHT = 1024, YELLOW = "#f3b51b", texture = picture(WIDTH, HEIGHT, draw => {
    const random = dice(59);
    draw.fillStyle = "rgba(24,17,8,.42)"; draw.fillRect(0, 0, WIDTH, HEIGHT);
    draw.fillStyle = YELLOW;
    const TEETH = 16, tall = HEIGHT / TEETH;
    for (const side of [0, 1]) {
      draw.fillRect(side ? WIDTH - 22 : 0, 0, 22, HEIGHT);
      for (let i = 0; i < TEETH; i++) { const edge = side ? WIDTH - 22 : 22, tip = side ? WIDTH - 82 : 82; draw.beginPath(); draw.moveTo(edge, i * tall + 5); draw.lineTo(tip, (i + 0.5) * tall); draw.lineTo(edge, (i + 1) * tall - 5); draw.fill(); }
    }
    for (const y of [HEIGHT / 4, HEIGHT * 3 / 4]) {
      // Longer along the road, as all paint is that is read from a car.
      draw.save(); draw.translate(WIDTH / 2, y); draw.scale(1, 1.45);
      const outline = (a: number) => ({ x: Math.cos(a) * 84, y: Math.sin(a) * 104 }), POINTS = 22;
      draw.beginPath();
      for (let i = 0; i < POINTS * 2; i++) { const { x, y: high } = outline(i / POINTS * Math.PI), by = i % 2 ? 1 : 1.24; draw.lineTo(x * by, high * by); }
      draw.closePath(); draw.fill(); draw.fillRect(-11, -158, 22, 44);
      draw.fillStyle = "rgba(30,20,8,.9)";
      for (let row = -3; row <= 3; row++) for (let i = -2; i <= 2; i++) {
        const x = (i + (row % 2 ? 0.5 : 0)) * 31, high = row * 26;
        if ((x / 74) ** 2 + (high / 94) ** 2 < 0.9) { draw.beginPath(); draw.moveTo(x - 10, high + 9); draw.lineTo(x, high - 11); draw.lineTo(x + 10, high + 9); draw.fill(); }
      }
      draw.restore(); draw.fillStyle = YELLOW;
    }
    // Tyres have worn it down to the stones.
    draw.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 5200; i++) { draw.fillStyle = `rgba(0,0,0,${0.25 + random() * 0.6})`; draw.beginPath(); draw.arc(random() * WIDTH, random() * HEIGHT, 0.6 + random() ** 4 * 6, 0, 7); draw.fill(); }
  });
  texture.wrapT = RepeatWrapping;
  return texture;
}
