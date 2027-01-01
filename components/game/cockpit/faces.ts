import { CanvasTexture, SRGBColorSpace } from "three";
import { stationOf, type StationId } from "../radio/stations";
import type { Signal } from "../radio/tuner";
import { HIGH_BEAM } from "../ui/highBeamSign";
import { LAMPS, needleTurn, type Dial } from "./dials";

const INK = "#f2f0e8", RED = "#ff3b2e", AMBER = "#ff9a2e", GROUND = "#0b0c0e";
const LETTERS = '"Barlow Semi Condensed", "Arial Narrow", Arial, sans-serif';

/** A picture that is drawn on a canvas and can be drawn again. */
export class Face {
  readonly texture: CanvasTexture;
  private readonly context: CanvasRenderingContext2D;
  constructor(readonly width: number, readonly height: number) {
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    this.context = canvas.getContext("2d")!;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
  }
  draw(paint: (context: CanvasRenderingContext2D) => void) {
    this.context.save();
    paint(this.context);
    this.context.restore();
    this.texture.needsUpdate = true;
  }
}

/** The matt black of a dial, with the fine rings that it was turned with. */
function ground(c: CanvasRenderingContext2D, size: number) {
  c.fillStyle = GROUND;
  c.fillRect(0, 0, size, size);
  c.translate(size / 2, size / 2);
  for (let r = 4; r < size / 2; r += 3) {
    c.strokeStyle = `rgba(255,255,255,${0.012 + 0.02 * ((r * 7919) % 13) / 13})`;
    c.beginPath();
    c.arc(0, 0, r, 0, 7);
    c.stroke();
  }
}

type Marks = { dial: Dial; step: number; fine: number; label: (value: number) => string; title: string; unit?: string; letters?: number };
/** A round dial with its marks and figures, in the places where needleTurn points. */
export function dialFace({ dial, step, fine, label, title, unit, letters = 0.17 }: Marks) {
  const size = 512, half = size / 2, face = new Face(size, size);
  face.draw(c => {
    ground(c, size);
    c.textAlign = "center";
    c.textBaseline = "middle";
    const red = dial.red ?? Infinity, way = (value: number) => -needleTurn(dial, value) - Math.PI / 2;
    if (red < dial.to) {
      c.strokeStyle = RED;
      c.lineWidth = half * 0.05;
      c.beginPath();
      c.arc(0, 0, half * 0.9, way(red), way(dial.to));
      c.stroke();
    }
    const count = Math.round((dial.to - dial.from) / fine), each = Math.round(step / fine);
    for (let i = 0; i <= count; i++) {
      const value = dial.from + i * fine, a = way(value), big = i % each === 0;
      c.strokeStyle = c.fillStyle = value >= red - 1e-6 ? RED : INK;
      c.lineWidth = half * (big ? 0.026 : 0.011);
      c.beginPath();
      c.moveTo(Math.cos(a) * half * (big ? 0.79 : 0.85), Math.sin(a) * half * (big ? 0.79 : 0.85));
      c.lineTo(Math.cos(a) * half * 0.93, Math.sin(a) * half * 0.93);
      c.stroke();
      if (!big) continue;
      c.font = `600 ${half * letters}px ${LETTERS}`;
      c.fillText(label(value), Math.cos(a) * half * 0.62, Math.sin(a) * half * 0.62);
    }
    c.fillStyle = INK;
    c.font = `500 ${half * 0.1}px ${LETTERS}`;
    c.fillText(title, 0, -half * 0.3);
    if (unit) c.fillText(unit, 0, half * 0.84);
  });
  return face;
}

/** Fuel on the left and temperature on the right, each with a short scale. Its lamps are drawn by lampFace. */
export function fuelFace() {
  const size = 512, half = size / 2, face = new Face(size, size);
  face.draw(c => {
    ground(c, size);
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (const [side, low, high, name] of [[-1, "E", "F", "FUEL"], [1, "C", "H", "TEMP"]] as const) {
      for (let i = 0; i <= 8; i++) {
        const a = (side < 0 ? Math.PI : 0) + side * (0.75 - i * 0.1875) * 1.05, hot = side > 0 ? i > 6 : i < 1;
        c.strokeStyle = hot ? RED : INK;
        c.lineWidth = half * (i % 4 ? 0.012 : 0.028);
        c.beginPath();
        c.moveTo(Math.cos(a) * half * (i % 4 ? 0.84 : 0.77), Math.sin(a) * half * (i % 4 ? 0.84 : 0.77));
        c.lineTo(Math.cos(a) * half * 0.92, Math.sin(a) * half * 0.92);
        c.stroke();
      }
      c.fillStyle = INK;
      c.font = `600 ${half * 0.15}px ${LETTERS}`;
      c.fillText(high, side * half * 0.48, -half * 0.56);
      c.fillText(low, side * half * 0.48, half * 0.56);
      c.font = `500 ${half * 0.085}px ${LETTERS}`;
      c.fillText(name, side * half * 0.3, -half * 0.2);
    }
  });
  return face;
}

/** The lamps on a strip of their own: the handbrake and the high beam. */
export const lampFace = () => new Face(256, 128);
export function drawLamps(face: Face, lit: number) {
  face.draw(c => {
    c.clearRect(0, 0, 256, 128);
    LAMPS.forEach((lamp, i) => {
      const on = !!(lit & 1 << i);
      c.save();
      c.translate(64 + i * 128, 64);
      c.globalAlpha = on ? 1 : 0.12;
      c.strokeStyle = c.fillStyle = lamp === "handbrake" ? RED : "#4b9dff";
      c.lineWidth = 7;
      c.lineCap = c.lineJoin = "round";
      if (lamp === "handbrake") {
        c.beginPath(); c.arc(0, 0, 26, 0, 7); c.stroke();
        c.beginPath(); c.arc(0, 0, 40, 2.4, 3.9); c.stroke();
        c.beginPath(); c.arc(0, 0, 40, -0.75, 0.75); c.stroke();
        c.font = `700 36px ${LETTERS}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("P", 0, 2);
      } else {
        c.scale(2.6, 2.6);
        c.translate(-14, -13);
        c.lineWidth = 2.8;
        c.stroke(new Path2D(HIGH_BEAM));
      }
      c.restore();
    });
  });
}

/** A small window with lit figures in a dial. */
export const windowFace = (width: number) => new Face(width, 128);
export function drawWindow(face: Face, text: string, unit = "") {
  const { width, height } = face;
  face.draw(c => {
    c.fillStyle = "#1a0d05";
    c.fillRect(0, 0, width, height);
    c.strokeStyle = "#3a3c40";
    c.lineWidth = 6;
    c.strokeRect(3, 3, width - 6, height - 6);
    c.fillStyle = AMBER;
    c.textBaseline = "middle";
    c.textAlign = "center";
    c.font = `700 ${height * 0.86}px ${LETTERS}`;
    c.fillText(text, unit ? width * 0.4 : width / 2, height * 0.55);
    if (!unit) return;
    c.font = `600 ${height * 0.32}px ${LETTERS}`;
    c.fillText(unit, width * 0.83, height * 0.68);
  });
}

const HEARD: Record<Signal, string> = { off: "", tuning: "Tuning in", on: "Live", lost: "No signal", blocked: "Press anything to hear it" };
/** The radio on the screen in the middle. Live radio tells no titles, so it is the station that shows. */
export function drawRadio(face: Face, id: StationId | null, signal: Signal) {
  const { width, height } = face, station = stationOf(id);
  face.draw(c => {
    const shade = c.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0, "#0d2730");
    shade.addColorStop(1, "#050d11");
    c.fillStyle = shade;
    c.fillRect(0, 0, width, height);
    c.textBaseline = "alphabetic";
    // The name comes first: from the driver's seat the lower part is often out of the picture.
    c.fillStyle = INK;
    c.font = `700 ${height * 0.25}px ${LETTERS}`;
    c.fillText(station?.short ?? "Radio off", width * 0.07, height * 0.27, width * 0.86);
    c.fillStyle = "#37e5e7";
    c.fillRect(width * 0.07, height * 0.36, width * 0.86, 4);
    c.fillStyle = "#a9c3ca";
    c.font = `500 ${height * 0.11}px ${LETTERS}`;
    c.fillText(station?.plays ?? "", width * 0.07, height * 0.56, width * 0.86);
    c.fillStyle = signal === "on" ? "#37e5e7" : AMBER;
    c.fillText(station ? HEARD[signal] : "", width * 0.07, height * 0.76, width * 0.86);
  });
}
