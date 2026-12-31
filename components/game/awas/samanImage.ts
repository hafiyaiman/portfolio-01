import { BADGE, BADGE_ART } from "../ui/badgeArt.ts";
import { GAME_LINK, samanLines, type Saman } from "./samanText.ts";

const WIDTH = 1080, PICTURE = 810, STRIP = 178, CREDIT = 132, EDGE = 14;
/** A picture darker than this on average is lifted, by so much at most, as a camera with a flash would. */
const BRIGHT = 96, MOST_LIFT = 2.4;

/** The pixels of WebGL begin at the bottom. */
function printed({ data, width, height }: { data: Uint8Array; width: number; height: number }) {
  let sum = 0;
  for (let i = 0; i < data.length; i += 64) sum += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
  const lift = Math.min(MOST_LIFT, Math.max(1, BRIGHT / Math.max(1, sum / (data.length / 64))));
  // Dark parts are lifted, and bright ones keep their drawing.
  const curve = Uint8ClampedArray.from({ length: 256 }, (_, v) => 255 * (1 - (1 - v / 255) ** lift));
  const canvas = document.createElement("canvas"), image = new ImageData(width, height);
  canvas.width = width; canvas.height = height;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = ((height - 1 - y) * width + x) * 4, to = (y * width + x) * 4, grain = (Math.random() - 0.5) * 9;
    for (let k = 0; k < 3; k++) image.data[to + k] = curve[data[from + k]] + grain;
    image.data[to + 3] = 255;
  }
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return canvas;
}

/** The summons as one picture: what the camera saw, its black strip, and where the game can be found. */
export async function drawSaman(saman: Saman, pixels: { data: Uint8Array; width: number; height: number }): Promise<Blob> {
  const canvas = document.createElement("canvas"), draw = canvas.getContext("2d")!;
  canvas.width = WIDTH; canvas.height = PICTURE + STRIP + CREDIT;
  draw.fillStyle = "#000";
  draw.fillRect(0, 0, WIDTH, canvas.height);
  draw.drawImage(printed(pixels), 0, 0, WIDTH, PICTURE);

  draw.fillStyle = "#fff";
  draw.textBaseline = "middle";
  draw.font = "500 41px Arial, Helvetica, sans-serif";
  samanLines(saman).forEach((line, i) => draw.fillText(line, EDGE, PICTURE + 36 + i * 53, WIDTH - 2 * EDGE));

  // The credit is a bar of its own, so that nobody takes the picture for a real summons.
  const top = PICTURE + STRIP, middle = top + CREDIT / 2, font = getComputedStyle(document.querySelector("[data-driving-game]") ?? document.body).getPropertyValue("--font-display") || "Impact";
  draw.fillStyle = "#0b151e";
  draw.fillRect(0, top, WIDTH, CREDIT);
  draw.fillStyle = "#ffc354";
  draw.fillRect(0, top, WIDTH, 5);
  draw.save();
  const scale = 0.37;
  draw.translate(66 - BADGE.x * scale, middle + 3 - BADGE.y * scale);
  draw.scale(scale, scale);
  draw.lineCap = draw.lineJoin = "round";
  for (const { d, fill, stroke, width } of BADGE_ART) {
    const path = new Path2D(d);
    if (fill !== "none") { draw.fillStyle = fill; draw.fill(path); }
    if (stroke) { draw.strokeStyle = stroke; draw.lineWidth = width ?? 1; draw.stroke(path); }
  }
  draw.restore();
  draw.fillStyle = "#fff7e6";
  draw.font = `400 42px ${font}, Impact, sans-serif`;
  draw.fillText("PUNCAK RACING", 136, middle - 17, 460);
  draw.fillStyle = "#c4ced3";
  draw.font = "500 23px Arial, Helvetica, sans-serif";
  draw.fillText("Saman permainan, bukan saman sebenar", 136, middle + 31, 460);
  draw.textAlign = "right";
  draw.fillStyle = "#ffc354";
  draw.font = "700 37px Arial, Helvetica, sans-serif";
  draw.fillText(GAME_LINK, WIDTH - 26, middle - 17, 420);
  draw.fillStyle = "#c4ced3";
  draw.font = "500 21px Arial, Helvetica, sans-serif";
  draw.fillText("Peta © OpenStreetMap contributors", WIDTH - 26, middle + 31, 420);
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/jpeg", 0.92));
}
