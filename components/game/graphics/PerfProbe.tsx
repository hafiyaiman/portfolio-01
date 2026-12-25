"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useBeforePhysicsStep } from "@react-three/rapier";
import { Quaternion, Vector3 } from "three";
import { routeFrame } from "../environment/route";
import { carBody, movedCar } from "../physics/carBody";
import { PHYSICS_DT } from "../physics/driftMath";
import { S15 } from "../physics/s15Physics";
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
  /** Puts the car on the road at a distance, facing away from Sempah. */
  teleport: (distance: number) => void;
  /** Moves the car along the centreline at a speed in m/s and records it. A negative speed
   * drives down towards Sempah, facing that way, and stops at the closed lower end. */
  glide: (from: number, speed: number, seconds: number) => Promise<RecordResult>;
};
type PerfWindow = Window & { __GAME_PERF__?: PerfApi };

const UP = new Vector3(0, 1, 0);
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

function placeCar(distance: number, speed: number, direction: 1 | -1 = speed < 0 ? -1 : 1) {
  const rb = carBody.current;
  if (!rb) throw new Error("The car is not loaded yet.");
  if (!Number.isFinite(distance) || !Number.isFinite(speed))
    throw new Error("Distance and speed must be finite numbers.");
  const along = Math.max(0, distance);
  const { point, tangent } = routeFrame(along);
  tangent.multiplyScalar(direction);
  const pace = along === distance ? Math.abs(speed) : 0;
  const height = point.y + S15.cgHeight + 0.25;
  const yaw = new Quaternion().setFromAxisAngle(
    UP,
    Math.atan2(tangent.x, tangent.z),
  );
  rb.setTranslation({ x: point.x, y: height, z: point.z }, true);
  rb.setRotation(yaw, true);
  rb.setLinvel(
    { x: tangent.x * pace, y: tangent.y * pace, z: tangent.z * pace },
    true,
  );
  rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
  movedCar.place = { distance: along, direction };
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
      teleport: (distance) => {
        if (gliding.current) throw new Error("A glide is still running.");
        placeCar(distance, 0);
        recenterCamera();
      },
      glide: async (from, speed, seconds) => {
        if (gliding.current) throw new Error("A glide is still running.");
        if (useGameStore.getState().paused)
          throw new Error("The game is paused; resume it before gliding.");
        placeCar(from, speed);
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
