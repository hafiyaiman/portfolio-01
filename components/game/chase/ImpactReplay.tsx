"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { PursuitImpacts } from "./chaseImpact";
import styles from "./Chase.module.css";

const WIDTH = 224, HEIGHT = 126;
const BEFORE = 390, AFTER = 210, SAMPLE = 31, RATE = 0.4;
const FRAME_LIMIT = Math.ceil((BEFORE + AFTER) / SAMPLE) + 2;

type Frame = { at: number; draw: CanvasRenderingContext2D };
type Replay = { frames: Frame[]; start: number; shown: Frame | null };
type Output = RefObject<HTMLElement | null>;

export function ImpactReplay({ output }: { output: Output }) {
  return <figure ref={output} className={styles.replay} aria-hidden="true" hidden>
    <figcaption><span>Impact replay</span><span>0.4×</span></figcaption>
    <canvas width={WIDTH} height={HEIGHT} />
  </figure>;
}

export function CaptureImpactReplay({ impacts, output }: { impacts: PursuitImpacts; output: Output }) {
  const frames = useRef<Frame[]>([]), spare = useRef<Frame[]>([]);
  const playing = useRef<Replay | null>(null), pending = useRef<number | null>(null);
  const handled = useRef(impacts.major), motion = useRef(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const figure = output.current;
    const update = () => {
      motion.current = !preference.matches;
      if (motion.current) return;
      figure?.toggleAttribute("hidden", true);
      spare.current.push(...frames.current, ...(playing.current?.frames ?? []));
      frames.current = [];
      playing.current = null;
      pending.current = null;
    };
    update();
    preference.addEventListener("change", update);
    return () => {
      preference.removeEventListener("change", update);
      figure?.toggleAttribute("hidden", true);
    };
  }, [output]);

  // Picture renders at priority 1. Copy it before the browser presents and clears WebGL's buffer.
  useFrame(({ gl }) => {
    const figure = output.current;
    if (!motion.current || !figure) return;
    const now = performance.now(), clip = playing.current;
    if (clip) {
      const timestamp = clip.frames[0].at + (now - clip.start) * RATE;
      const frame = clip.frames.findLast(sample => sample.at <= timestamp) ?? clip.frames[0];
      if (timestamp > clip.frames[clip.frames.length - 1].at + SAMPLE) {
        playing.current = null;
        spare.current.push(...clip.frames);
        figure.toggleAttribute("hidden", true);
      } else if (frame !== clip.shown) {
        const draw = figure.querySelector("canvas")?.getContext("2d");
        if (draw) {
          draw.drawImage(frame.draw.canvas, 0, 0);
          figure.toggleAttribute("hidden", false);
          clip.shown = frame;
        }
      }
      return;
    }

    const list = frames.current, screen = gl.domElement;
    if (!screen.width || !screen.height) return;
    const last = list[list.length - 1];
    if (last && now - last.at > 300) {
      spare.current.push(...list);
      list.length = 0;
      pending.current = null;
    }
    if (impacts.major !== handled.current) {
      handled.current = impacts.major;
      const hit = impacts.major?.at;
      if (hit !== undefined && list.length && list[0].at < hit && now - hit < AFTER) pending.current = hit;
    }
    if (last && now - last.at < SAMPLE) return;

    const oldest = (pending.current ?? now) - BEFORE;
    while (list.length && (list[0].at < oldest || list.length >= FRAME_LIMIT)) spare.current.push(list.shift()!);
    let frame = spare.current.pop();
    if (!frame) {
      const canvas = document.createElement("canvas");
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      const draw = canvas.getContext("2d", { alpha: false });
      if (!draw) return;
      frame = { at: now, draw };
    }
    const wide = Math.min(screen.width, screen.height * WIDTH / HEIGHT), high = wide * HEIGHT / WIDTH;
    frame.draw.drawImage(screen, (screen.width - wide) / 2, (screen.height - high) * 0.58, wide, high, 0, 0, WIDTH, HEIGHT);
    frame.at = now;
    list.push(frame);
    if (pending.current !== null && now >= pending.current + AFTER) {
      if (list.length >= 4 && list[0].at < pending.current) {
        playing.current = { frames: list, start: now, shown: null };
        frames.current = [];
      }
      pending.current = null;
    }
  }, 2);
  return null;
}
