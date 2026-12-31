"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, LinearFilter, type Group, type MeshBasicMaterial, RepeatWrapping, SRGBColorSpace } from "three";
import { serverClock } from "../multiplayer/connection";
import { frameStats } from "../graphics/frameStats";
import { daylight } from "../graphics/nightLights";
import { serverNow, temperatureNow } from "../weather/useWeatherStore";
import { PICTURES, pictureAt, SCREEN, segmentsOf, tickerAt } from "./papanSuhu";
import { papanSuhuPlace } from "./track";
import { keepSeen } from "../graphics/film";

const SEEN = 700, WIDE = 1024, HIGH = 480;
const { origin, front } = papanSuhuPlace();
/** Brightness of the picture under the sun, as a share of that at night. */
const DAY = 0.72;
const FONT = "'Barlow Semi Condensed', 'Arial Narrow', Arial, sans-serif";

function words(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left") {
  c.font = `700 ${size}px ${FONT}`;
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(text, x, y);
}

/** Three pictures of our own, each a view out of the game with a few words on it: the peak, the kabus, and a drift. */
const PLACES = ["puncak", "kabus", "drift"].map(name => `/maps/genting/suhu/${name}.webp?v=1`);
const WORDS: ((c: CanvasRenderingContext2D) => void)[] = [
  c => {
    shade(c, 0, 0, 640, 0, "8,24,34");
    words(c, "SELAMAT DATANG", 56, 300, 92, "#ffffff");
    words(c, "KE PUNCAK", 56, 392, 92, "#ffe08a");
  },
  c => {
    shade(c, 0, HIGH, 0, 200, "6,30,38");
    words(c, "KABUS TEBAL?", 512, 366, 108, "#ffffff", "center");
    words(c, "PASANG LAMPU, PANDU PERLAHAN", 512, 432, 54, "#ffe08a", "center");
  },
  c => {
    shade(c, 0, 0, 700, 0, "40,6,30");
    words(c, "LEPAK DULU,", 56, 296, 104, "#ffffff");
    words(c, "DRIFT KEMUDIAN", 56, 396, 104, "#ffd35c");
  },
];
/** Darkens the picture from one place towards another, so that words stand out. */
function shade(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string) {
  const fill = c.createLinearGradient(x0, y0, x1, y1);
  fill.addColorStop(0, `rgba(${color},0.8)`);
  fill.addColorStop(1, `rgba(${color},0)`);
  c.fillStyle = fill;
  c.fillRect(0, 0, WIDE, HIGH);
}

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

/** Until a view has loaded, the words stand on blue, as on the real screen between two pictures. */
function drawPictures(c: CanvasRenderingContext2D, views: (HTMLImageElement | null)[]) {
  WORDS.forEach((write, i) => {
    c.save();
    c.translate(0, i * HIGH);
    c.beginPath();
    c.rect(0, 0, WIDE, HIGH);
    c.clip();
    c.fillStyle = "#2f63c4";
    c.fillRect(0, 0, WIDE, HIGH);
    const view = views[i];
    if (view) c.drawImage(view, 0, 0, WIDE, HIGH);
    write(c);
    gaps(c, WIDE, HIGH, 6);
    c.restore();
  });
}

function turnTo(texture: CanvasTexture, picture: number) {
  texture.offset.y = 1 - (picture + 1) / PICTURES;
}

function runTo(texture: CanvasTexture, share: number) {
  texture.offset.x = share;
}

/** Pixels of the box with the numbers. */
const BOX = { width: 336, height: 174 };
/** Bars of a seven-segment digit as x, y, width and height in shares of it: top, upper right, lower right, bottom, lower left, upper left, middle. */
const BARS = [[0.1, 0, 0.8, 0.1], [0.82, 0.06, 0.18, 0.41], [0.82, 0.53, 0.18, 0.41], [0.1, 0.9, 0.8, 0.1], [0, 0.53, 0.18, 0.41], [0, 0.06, 0.18, 0.41], [0.1, 0.45, 0.8, 0.1]];

/** Red bars like those of the real box: the number, a small square for the degrees and a C. Bars that are off still show a little. */
function drawNumbers({ context: c, texture }: ReturnType<typeof makeTexture>, degrees: number) {
  c.shadowBlur = 0;
  c.fillStyle = "#0b0506";
  c.fillRect(0, 0, BOX.width, BOX.height);
  const digit = (symbol: string, x: number, y: number, width: number, height: number) => {
    const lit = segmentsOf(symbol);
    BARS.forEach(([left, top, wide, high], i) => {
      c.fillStyle = lit[i] ? "#ff2a1a" : "#240a0a";
      c.shadowColor = "#ff1408";
      c.shadowBlur = lit[i] ? 9 : 0;
      c.fillRect(x + left * width, y + top * height, wide * width, high * height);
    });
  };
  const text = String(degrees).padStart(2, " ");
  digit(text[0], 34, 22, 74, 130);
  digit(text[1], 130, 22, 74, 130);
  digit("C", 236, 62, 62, 90);
  c.strokeStyle = "#ff2a1a";
  c.lineWidth = 9;
  c.shadowBlur = 9;
  c.strokeRect(224, 26, 24, 24);
  c.shadowBlur = 0;
  gaps(c, BOX.width, BOX.height, 6);
  texture.needsUpdate = true;
}

/** Pixels per metre of the running text, and the whole length of its strip. */
const DENSE = 128, STRIP = 4096;
const NEWS = "Selamat datang ke Genting Highlands      Kabus tebal: pasang lampu dan pandu perlahan      Turun bukit guna gear rendah      Welcome to the peak, drive safely";
function drawNews({ context: c, texture }: ReturnType<typeof makeTexture>) {
  const high = Math.round(SCREEN.ticker * DENSE);
  c.fillStyle = "#7d0f0c";
  c.fillRect(0, 0, STRIP, high);
  c.font = `700 40px ${FONT}`;
  c.textAlign = "left";
  c.fillStyle = "#fff4ee";
  // Set to fill the strip, so that its end meets its beginning.
  c.save();
  c.scale(STRIP / (c.measureText(NEWS).width + 120), 1);
  c.fillText(NEWS, 60, high * 0.76);
  c.restore();
  gaps(c, STRIP, high, 6);
  texture.needsUpdate = true;
}

/** The lit parts of the Papan Suhu: three pictures in turn, a line of running text below them, and the temperature there. The frame around them belongs to the world cells. */
export function SuhuScreen({ workshop = false }: { workshop?: boolean } = {}) {
  const group = useRef<Group>(null), shown = useRef<number | null>(null);
  const picture = useMemo(() => {
    const { context, texture } = makeTexture(WIDE, HIGH * PICTURES);
    drawPictures(context, []);
    texture.repeat.set(1, 1 / PICTURES);
    // Smaller copies would mix neighbouring pictures at their edges.
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    return { context, texture };
  }, []);
  const numbers = useMemo(() => makeTexture(BOX.width, BOX.height), []);
  const news = useMemo(() => {
    const made = makeTexture(STRIP, Math.round(SCREEN.ticker * DENSE));
    drawNews(made);
    made.texture.wrapS = RepeatWrapping;
    made.texture.repeat.x = SCREEN.width * DENSE / STRIP;
    return made;
  }, []);
  const lit = useRef<MeshBasicMaterial>(null), line = useRef<MeshBasicMaterial>(null);
  const still = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  useEffect(() => {
    let gone = false;
    // The views, and the typeface of the menus, may arrive after the first drawing.
    const typeface = document.fonts.load(`700 40px ${FONT}`).catch(() => { /* The plain letters stay. */ });
    const views = PLACES.map(async place => {
      const view = new Image();
      view.src = place;
      return view.decode().then(() => view, () => null);
    });
    void Promise.all([Promise.all(views), typeface]).then(([loaded]) => {
      if (gone) return;
      drawPictures(picture.context, loaded);
      picture.texture.needsUpdate = true;
      drawNews(news);
    });
    return () => { gone = true; picture.texture.dispose(); numbers.texture.dispose(); news.texture.dispose(); };
  }, [picture, numbers, news]);

  useFrame(({ camera }) => {
    const near = camera.position.distanceToSquared(origin) < SEEN * SEEN;
    group.current!.visible = near;
    if (!near) return;
    const now = workshop ? serverNow() : serverClock.ready ? serverClock.now(frameStats.now) : Date.now();
    turnTo(picture.texture, pictureAt(now, still.matches));
    runTo(news.texture, tickerAt(now, STRIP / DENSE, still.matches));
    // By day the sun washes the lamps out; at night they are the brightest thing around.
    const bright = DAY + (1 - DAY) * daylight.night;
    lit.current!.color.setScalar(bright);
    line.current!.color.setScalar(bright);
    const degrees = Math.round(temperatureNow(origin.y));
    if (degrees === shown.current) return;
    shown.current = degrees;
    drawNumbers(numbers, degrees);
  });

  const { width, bottom, top, board, ticker } = SCREEN, base = bottom + ticker;
  return (
    <group ref={group} position={origin} rotation-y={Math.atan2(front.x, front.z)}>
      <mesh position={[0, (base + top) / 2, SCREEN.front]}>
        <planeGeometry args={[width, top - base]} />
        <meshBasicMaterial ref={lit} map={picture.texture} toneMapped={false} onBeforeCompile={keepSeen} />
      </mesh>
      <mesh position={[0, bottom + ticker / 2, SCREEN.front]}>
        <planeGeometry args={[width, ticker]} />
        <meshBasicMaterial ref={line} map={news.texture} toneMapped={false} onBeforeCompile={keepSeen} />
      </mesh>
      <mesh position={[0, (board.bottom + board.top) / 2, SCREEN.front]}>
        <planeGeometry args={[board.width, board.top - board.bottom]} />
        <meshBasicMaterial map={numbers.texture} toneMapped={false} onBeforeCompile={keepSeen} />
      </mesh>
    </group>
  );
}
