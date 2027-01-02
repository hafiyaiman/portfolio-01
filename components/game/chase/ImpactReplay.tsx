"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { PursuitImpacts } from "./chaseImpact";
import { replayReadback } from "./replayReadback";
import styles from "./Chase.module.css";

const WIDTH = 224, HEIGHT = 126;
const BEFORE = 390, AFTER = 210, SAMPLE = 31, RATE = 0.4;
const FRAME_LIMIT = Math.ceil((BEFORE + AFTER) / SAMPLE) + 2;

type Frame = { at: number; rgba: Uint8Array };
type Replay = { frames: Frame[]; start: number; shown: Frame | null };
type Output = RefObject<HTMLElement | null>;

export function ImpactReplay({ output }: { output: Output }) {
  return <figure ref={output} className={styles.replay} aria-hidden="true" hidden>
    <figcaption><span>Impact replay</span><span>0.4×</span></figcaption>
    <canvas width={WIDTH} height={HEIGHT} />
  </figure>;
}

export function CaptureImpactReplay({ impacts, output }: { impacts: PursuitImpacts; output: Output }) {
  const frames = useRef<Frame[]>([]), spare = useRef<Uint8Array[]>([]);
  const playing = useRef<Replay | null>(null), pending = useRef<number | null>(null);
  const handled = useRef(impacts.major), motion = useRef(false);
  const reader = useRef<ReturnType<typeof replayReadback> | null>(null);
  const sampled = useRef(-Infinity), image = useRef<ImageData | null>(null);
  const screen = useThree(state => state.gl.domElement);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const figure = output.current;
    const reset = () => {
      figure?.toggleAttribute("hidden", true);
      reader.current?.dispose();
      reader.current = null;
      spare.current.push(...frames.current.map(frame => frame.rgba), ...(playing.current?.frames.map(frame => frame.rgba) ?? []));
      frames.current = [];
      playing.current = null;
      pending.current = null;
    };
    const update = () => {
      motion.current = !preference.matches;
      if (!motion.current) reset();
    };
    update();
    preference.addEventListener("change", update);
    screen.addEventListener("webglcontextlost", reset);
    screen.addEventListener("webglcontextrestored", reset);
    return () => {
      preference.removeEventListener("change", update);
      screen.removeEventListener("webglcontextlost", reset);
      screen.removeEventListener("webglcontextrestored", reset);
      reset();
    };
  }, [output, screen]);

  // Picture renders at priority 1. Queue the copy before the browser clears the buffer.
  useFrame(({ gl }) => {
    const figure = output.current;
    if (!motion.current || !figure) return;
    const now = performance.now(), clip = playing.current;
    if (clip) {
      const timestamp = clip.frames[0].at + (now - clip.start) * RATE;
      const frame = clip.frames.findLast(sample => sample.at <= timestamp) ?? clip.frames[0];
      if (timestamp > clip.frames[clip.frames.length - 1].at + SAMPLE) {
        playing.current = null;
        spare.current.push(...clip.frames.map(frame => frame.rgba));
        figure.toggleAttribute("hidden", true);
      } else if (frame !== clip.shown) {
        const draw = figure.querySelector("canvas")?.getContext("2d");
        if (draw) {
          const pixels = image.current ??= draw.createImageData(WIDTH, HEIGHT), row = WIDTH * 4;
          for (let y = 0; y < HEIGHT; y++) pixels.data.set(frame.rgba.subarray(y * row, (y + 1) * row), (HEIGHT - 1 - y) * row);
          draw.putImageData(pixels, 0, 0);
          figure.toggleAttribute("hidden", false);
          clip.shown = frame;
        }
      }
      return;
    }

    if (reader.current === null) reader.current = replayReadback(gl.getContext(), WIDTH, HEIGHT);
    const capture = reader.current;
    if (!capture) return;
    const list = frames.current;
    const last = list[list.length - 1];
    if (last && now - last.at > 850) {
      spare.current.push(...list.map(frame => frame.rgba));
      list.length = 0;
      pending.current = null;
    }
    if (impacts.major !== handled.current) {
      handled.current = impacts.major;
      const hit = impacts.major?.at;
      if (hit !== undefined && list.length && list[0].at < hit && now - hit < 2 * AFTER) pending.current = hit;
    }
    const oldest = (pending.current ?? now) - BEFORE;
    while (list.length && (list[0].at < oldest || list.length >= FRAME_LIMIT)) spare.current.push(list.shift()!.rgba);
    const frame = capture.take(() => spare.current.pop() ?? new Uint8Array(WIDTH * HEIGHT * 4));
    if (frame && frame.at >= oldest) list.push(frame);
    else if (frame) spare.current.push(frame.rgba);
    if (pending.current !== null && frame && frame.at >= pending.current + AFTER) {
      if (list.length >= 3 && list[0].at < pending.current) {
        playing.current = { frames: list, start: now, shown: null };
        frames.current = [];
        pending.current = null;
      } else if (frame.at >= pending.current + 2 * AFTER) {
        pending.current = null;
      }
    }
    if (!playing.current && now - sampled.current >= SAMPLE && capture.queue(now)) sampled.current = now;
  }, 2);
  return null;
}
