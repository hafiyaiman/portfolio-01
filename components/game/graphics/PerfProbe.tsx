"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useBeforePhysicsStep } from "@react-three/rapier";
import { floorLevel } from "../environment/parkingFloors";
import { roofSurface } from "../environment/roofStrip";
import { roadSurfaceHeightAt } from "../environment/track";
import { carBody } from "../physics/carBody";
import { PHYSICS_DT } from "../physics/driftMath";
import { routeFrame } from "../environment/route";
import { placeCar } from "../physics/placeCar";
import type { WeatherChoice } from "../weather/skies";
import { useWeatherStore } from "../weather/useWeatherStore";
import { useGameStore } from "../stores/useGameStore";

type FrameSample = { triangles: number; drawCalls: number };
type LongFrame = { at: number; ms: number };
export type RecordResult = {
  fps: number;
  median: number;
  p95: number;
  p99: number;
  max: number;
  over50: number;
  longest: LongFrame[];
};
/** Distances are metres along the whole route: 0 at Genting Sempah, CLIMB_LENGTH
 * (about 13,177) at the join, then round the loop. They keep lapping past ROUTE_LENGTH. */
type PerfApi = {
  /** What the last frame drew, shadow and reflection passes included. */
  sample: () => FrameSample;
  /** Frame times of the game as it is, for some seconds. */
  record: (seconds: number) => Promise<RecordResult>;
  /** Puts the car on the road at a distance, facing away from Sempah, or towards it when `way` is -1. */
  teleport: (distance: number, way?: 1 | -1) => void;
  /** Puts the car anywhere on asphalt, such as the car park at the Papan Suhu, looking along a compass bearing in degrees. With `roof` it stands on the deck of the roof car park, or on that floor below it. */
  park: (x: number, z: number, bearing: number, roof?: boolean | number) => void;
  /** Throws the car at the divider beside a distance, on the right hand (1) or the left (-1), at a speed in km/h. */
  crash: (distance: number, side: 1 | -1, kmh?: number) => void;
  /** Stops time at an hour in Malaysia, 0 to 24, with this much kabus at the top, 0 to 1. */
  pretend: (hour: number, kabus: number, choice?: WeatherChoice) => void;
  /** Moves the car along the centreline at a speed in m/s and records it. A negative speed
   * drives down towards Sempah, facing that way, and stops at the closed lower end. */
  glide: (from: number, speed: number, seconds: number) => Promise<RecordResult>;
};
type PerfWindow = Window & { __GAME_PERF__?: PerfApi; __WEATHER__?: typeof useWeatherStore };

const LONGEST_COUNT = 10;

function summarize(frames: LongFrame[]): RecordResult {
  const sorted = frames.map((frame) => frame.ms).sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.ceil(sorted.length * p) - 1];
  const total = sorted.reduce((sum, ms) => sum + ms, 0);
  return {
    fps: (1000 * sorted.length) / total,
    median: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: sorted[sorted.length - 1],
    over50: sorted.filter((ms) => ms > 50).length,
    longest: [...frames].sort((a, b) => b.ms - a.ms).slice(0, LONGEST_COUNT),
  };
}

/** Times every animation frame, including ones the game chose not to render. */
function recordFrames(seconds: number, signal: AbortSignal) {
  return new Promise<RecordResult>((resolve, reject) => {
    const frames: LongFrame[] = [];
    let start: number | null = null;
    let previous: number | null = null;
    let request = 0;
    const stop = () => {
      cancelAnimationFrame(request);
      document.removeEventListener("visibilitychange", skipHiddenGap);
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      stop();
      reject(signal.reason);
    };
    // Browsers stop animation frames in hidden tabs; that gap is not a stall.
    const skipHiddenGap = () => {
      previous = null;
    };
    const tick = (now: number) => {
      start ??= now;
      if (previous !== null && now > previous)
        frames.push({ at: previous - start, ms: now - previous });
      previous = now;
      if (now - start >= seconds * 1000 && frames.length > 0) {
        stop();
        resolve(summarize(frames));
      } else request = requestAnimationFrame(tick);
    };
    if (!(seconds > 0 && Number.isFinite(seconds)) || signal.aborted) {
      reject(signal.reason ?? new Error("Seconds must be a positive number."));
      return;
    }
    document.addEventListener("visibilitychange", skipHiddenGap);
    signal.addEventListener("abort", abort);
    request = requestAnimationFrame(tick);
  });
}

const recenterCamera = () =>
  window.dispatchEvent(new Event("genting-reset-camera"));

function ActiveProbe() {
  const get = useThree((state) => state.get);
  const lastFrame = useRef<FrameSample>({ triangles: 0, drawCalls: 0 });
  const gliding = useRef<{
    distance: number;
    speed: number;
    cancel: AbortController;
  } | null>(null);

  // Before physics (-3), so nothing has drawn yet. Resetting here instead of in
  // each render() call keeps the shadow and reflection passes in the totals.
  useFrame(({ gl }) => {
    const { triangles, calls } = gl.info.render;
    lastFrame.current = { triangles, drawCalls: calls };
    gl.info.reset();
  }, -4);

  // Placing the car per physics step, not per frame, keeps its interpolated
  // motion even when frames and steps do not line up.
  useBeforePhysicsStep(() => {
    const glide = gliding.current;
    if (!glide || !carBody.current) return;
    placeCar(glide.distance, glide.speed);
    glide.distance += glide.speed * PHYSICS_DT;
  });

  useEffect(() => {
    const { info } = get().gl;
    const autoReset = info.autoReset;
    info.autoReset = false;
    info.reset();
    const unmounted = new AbortController();

    const api: PerfApi = {
      sample: () => ({ ...lastFrame.current }),
      record: (seconds) => recordFrames(seconds, unmounted.signal),
      teleport: (distance, way = 1) => {
        if (gliding.current) throw new Error("A glide is still running.");
        placeCar(distance, 0, way, true);
        recenterCamera();
      },
      park: (x, z, bearing, roof) => {
        const body = carBody.current;
        if (!body || gliding.current) throw new Error("The car is not free.");
        const half = (-bearing * Math.PI / 180 + Math.PI) / 2;
        body.setTranslation({ x, y: (typeof roof === "number" ? floorLevel(roof, x, z) : roof ? roofSurface(x, z) : roadSurfaceHeightAt(x, z)) + carBody.cgHeight + 0.25, z }, true);
        body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        recenterCamera();
      },
      crash: (distance, side, kmh = 150) => {
        const body = carBody.current;
        if (!body || gliding.current) throw new Error("The car is not free.");
        placeCar(distance, 0, 1, true);
        const { point, tangent, right } = routeFrame(distance), turn = 28 * Math.PI / 180, speed = kmh / 3.6;
        const x = tangent.x * Math.cos(turn) + right.x * side * Math.sin(turn), z = tangent.z * Math.cos(turn) + right.z * side * Math.sin(turn), half = Math.atan2(x, z) / 2;
        body.setTranslation({ x: point.x + right.x * side * 4, y: point.y + carBody.cgHeight + 0.15, z: point.z + right.z * side * 4 }, true);
        body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
        body.setLinvel({ x: x * speed, y: tangent.y * speed, z: z * speed }, true);
        recenterCamera();
      },
      pretend: (hour, kabus, choice = "real") => {
        // Damp air and cloud that give about this much kabus at the top.
        const sample = (temperature: number, share: number) => ({ temperature, humidity: 80 + 19 * share, lowCloud: 100 * share, visibility: 10_000 - 9000 * share });
        const day = Date.UTC(2026, 11, 27) + (hour - 8) * 3_600_000;
        useWeatherStore.setState({ time: "real", choice, pretend: { now: day, weather: { at: day, top: sample(15, kabus), foot: sample(21, kabus * 0.3), cloud: null, rain: [], dust: null } } });
      },
      glide: async (from, speed, seconds) => {
        if (gliding.current) throw new Error("A glide is still running.");
        if (useGameStore.getState().paused)
          throw new Error("The game is paused; resume it before gliding.");
        placeCar(from, speed, undefined, true);
        recenterCamera();
        const glide = { distance: from, speed, cancel: new AbortController() };
        gliding.current = glide;
        // A paused game stops rendering, which would make the recording look good.
        const unsubscribe = useGameStore.subscribe((state) => {
          if (state.paused)
            glide.cancel.abort(new Error("The game was paused during the glide."));
        });
        try {
          return await recordFrames(
            seconds,
            AbortSignal.any([glide.cancel.signal, unmounted.signal]),
          );
        } finally {
          unsubscribe();
          gliding.current = null;
          if (carBody.current) placeCar(glide.distance, 0, speed < 0 ? -1 : 1);
        }
      },
    };
    const target = window as PerfWindow;
    target.__GAME_PERF__ = api;
    target.__WEATHER__ = useWeatherStore;
    return () => {
      unmounted.abort(new Error("The performance probe was unmounted."));
      if (target.__GAME_PERF__ === api) delete target.__GAME_PERF__;
      info.autoReset = autoReset;
    };
  }, [get]);

  return null;
}

/** Measurement hook for `?perf`. Mount inside <Physics>. */
export function PerfProbe() {
  const [enabled] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("perf"),
  );
  return enabled ? <ActiveProbe /> : null;
}
