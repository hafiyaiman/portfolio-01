"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, LinearFilter, type Group, SRGBColorSpace } from "three";
import { serverClock } from "../multiplayer/connection";
import { frameStats } from "../graphics/frameStats";
import { temperatureAt } from "../weather/weather";
import { weatherNow } from "../weather/useWeatherStore";
import { PICTURES, pictureAt, SCREEN } from "./papanSuhu";
import { papanSuhuPlace } from "./track";

const SEEN = 700, WIDE = 1024, HIGH = 384;
const { origin, front } = papanSuhuPlace();
const FONT = "'Barlow Semi Condensed', 'Arial Narrow', Arial, sans-serif";

function words(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left") {
  c.font = `700 ${size}px ${FONT}`;
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(text, x, y);
}

function ridge(c: CanvasRenderingContext2D, base: number, tall: number, seed: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, HIGH);
  for (let x = 0; x <= WIDE; x += 8) c.lineTo(x, base - tall * (0.5 + 0.3 * Math.sin(x / 130 + seed) + 0.15 * Math.sin(x / 47 + seed * 3) + 0.05 * Math.sin(x / 17 + seed)));
  c.lineTo(WIDE, HIGH);
  c.fill();
}

function sky(c: CanvasRenderingContext2D, stops: string[]) {
  const fill = c.createLinearGradient(0, 0, 0, HIGH);
  stops.forEach((color, i) => fill.addColorStop(i / (stops.length - 1), color));
  c.fillStyle = fill;
  c.fillRect(0, 0, WIDE, HIGH);
}

/** Three pictures of our own: sunrise over the ridges, a word about kabus, and a drift. */
const DRAW: ((c: CanvasRenderingContext2D) => void)[] = [
  c => {
    sky(c, ["#16306b", "#c2508a", "#ffb35c", "#ffe2a0"]);
    c.fillStyle = "#fff1c4";
    c.beginPath();
    c.arc(735, 232, 58, 0, 7);
    c.fill();
    ridge(c, 330, 150, 1, "#8c4a86");
    ridge(c, 365, 120, 4, "#4c2f6b");
    ridge(c, 400, 90, 7, "#1d1b45");
    words(c, "SELAMAT DATANG", 56, 118, 92, "#ffffff");
    words(c, "KE PUNCAK", 56, 206, 92, "#ffe08a");
  },
  c => {
    sky(c, ["#0b5f73", "#5fa7ad", "#d8ecec"]);
    ridge(c, 280, 130, 2, "#2f7f86");
    for (const [y, a] of [[250, 0.55], [300, 0.7], [345, 0.85]]) {
      c.fillStyle = `rgba(236,246,246,${a})`;
      for (let x = -60; x < WIDE; x += 150) { c.beginPath(); c.ellipse(x + y % 70, y, 130, 26, 0, 0, 7); c.fill(); }
    }
    words(c, "KABUS TEBAL?", 512, 128, 104, "#ffffff", "center");
    words(c, "PASANG LAMPU, PANDU PERLAHAN", 512, 336, 56, "#06343f", "center");
  },
  c => {
    sky(c, ["#23063c", "#7a0f5b", "#ff5a36"]);
    c.lineCap = "round";
    for (const [r, color, w] of [[250, "#ffb13d", 20], [205, "#ffd98a", 9], [290, "#ff2e63", 9]] as const) {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.beginPath();
      c.arc(800, 420, r, Math.PI * 1.02, Math.PI * 1.72);
      c.stroke();
    }
    words(c, "LEPAK DULU,", 56, 150, 104, "#ffffff");
    words(c, "DRIFT KEMUDIAN", 56, 256, 104, "#ffd35c");
  },
];

function makeTexture(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { context: canvas.getContext("2d")!, texture };
}

/** Dark gaps between the lamps of the screen. */
function gaps(c: CanvasRenderingContext2D, width: number, height: number, step: number) {
  c.fillStyle = "rgba(0,0,0,0.16)";
  for (let x = 0; x < width; x += step) c.fillRect(x, 0, 1, height);
  for (let y = 0; y < height; y += step) c.fillRect(0, y, width, 1);
}

function drawPictures(c: CanvasRenderingContext2D) {
  DRAW.forEach((draw, i) => {
    c.save();
    c.translate(0, i * HIGH);
    c.beginPath();
    c.rect(0, 0, WIDE, HIGH);
    c.clip();
    draw(c);
    gaps(c, WIDE, HIGH, 6);
    c.restore();
  });
}

function turnTo(texture: CanvasTexture, picture: number) {
  texture.offset.y = 1 - (picture + 1) / PICTURES;
}

function drawNumbers({ context: c, texture }: ReturnType<typeof makeTexture>, degrees: number) {
  c.fillStyle = "#070303";
  c.fillRect(0, 0, 320, 128);
  words(c, `${degrees}°C`, 160, 108, 124, "#ff2416", "center");
  gaps(c, 320, 128, 5);
  texture.needsUpdate = true;
}

/** The lit parts of the Papan Suhu: three pictures in turn, and the temperature there. The frame around them belongs to the world cells. */
export function SuhuScreen() {
  const group = useRef<Group>(null), shown = useRef<number | null>(null);
  const picture = useMemo(() => {
    const { context, texture } = makeTexture(WIDE, HIGH * PICTURES);
    drawPictures(context);
    texture.repeat.set(1, 1 / PICTURES);
    // Smaller copies would mix neighbouring pictures at their edges.
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    return { context, texture };
  }, []);
  const numbers = useMemo(() => makeTexture(320, 128), []);
  const still = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  useEffect(() => {
    let gone = false;
    // The typeface of the menus may arrive after the first drawing.
    void document.fonts.load(`700 40px ${FONT}`).then(() => {
      if (gone) return;
      drawPictures(picture.context);
      picture.texture.needsUpdate = true;
      shown.current = null;
    }).catch(() => { /* The plain letters stay. */ });
    return () => { gone = true; picture.texture.dispose(); numbers.texture.dispose(); };
  }, [picture, numbers]);

  useFrame(({ camera }) => {
    const near = camera.position.distanceToSquared(origin) < SEEN * SEEN;
    group.current!.visible = near;
    if (!near) return;
    turnTo(picture.texture, pictureAt(serverClock.ready ? serverClock.now(frameStats.now) : Date.now(), still.matches));
    const degrees = Math.round(temperatureAt(weatherNow(), origin.y));
    if (degrees === shown.current) return;
    shown.current = degrees;
    drawNumbers(numbers, degrees);
  });

  const { width, bottom, top, board } = SCREEN;
  return (
    <group ref={group} position={origin} rotation-y={Math.atan2(front.x, front.z)}>
      <mesh position={[0, (bottom + top) / 2, SCREEN.front]}>
        <planeGeometry args={[width, top - bottom]} />
        <meshBasicMaterial map={picture.texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, (board.bottom + board.top) / 2, SCREEN.front]}>
        <planeGeometry args={[board.width, board.top - board.bottom]} />
        <meshBasicMaterial map={numbers.texture} toneMapped={false} />
      </mesh>
    </group>
  );
}
