"use client";
// @refresh reset

import { Suspense, useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { nearestRoute } from "./environment/route";
import { CarController } from "./physics/CarController";
import { PHYSICS_DT } from "./physics/driftMath";
import { spawnFrame } from "./physics/spawnFrame";
import { useGameStore } from "./stores/useGameStore";
import { FrameDriver } from "./graphics/FrameDriver";
import { Lighting } from "./graphics/Lighting";
import { PerfProbe } from "./graphics/PerfProbe";
import { Forest } from "./world/Forest";
import { StreamedWorld } from "./world/StreamedWorld";

function LoadingWorld() {
  // LoadingManager can publish synchronously during useGLTF's render. Keep this
  // message independent of its progress store to avoid cross-render updates.
  return <div className="pointer-events-none absolute inset-0 grid place-items-center">
    <div role="status" className="w-60 border-2 border-white/70 bg-zinc-900 p-5 text-center font-mono text-sm text-white">Loading mountain pass and Silvia S15...</div>
  </div>;
}

export default function GameCanvas() {
  const paused = useGameStore((state) => state.paused);
  const resetId = useGameStore((state) => state.resetId);
  const start = useGameStore((state) => state.runStart);
  const resumeAt = useGameStore((state) => state.resumeAt);
  const route = useMemo(() => ({ ...spawnFrame(start, resumeAt), nearestFrame: nearestRoute }), [start, resumeAt]);
  const [hidden, setHidden] = useState(false);
  const [groundReady, setGroundReady] = useState(false);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  // FrameDriver draws every driving frame and sets the resolution. Zero keeps
  // React Three Fiber from resetting that resolution on each render.
  return <><Canvas dpr={0} shadows="percentage" frameloop={paused && !hidden ? "demand" : "never"} camera={{ fov: 58, near: 0.1, far: 750 }} gl={{ antialias: false, powerPreference: "high-performance" }} fallback={<div className="p-12 text-white">WebGL is unavailable. Enable hardware acceleration and reload.</div>}>
    <FrameDriver driving={!paused && !hidden} />
    <Suspense fallback={null}>
      {/* Physics/interpolation must finish before the follow camera (-2) and controls (-1). */}
      <Physics updatePriority={-3} timeStep={PHYSICS_DT} paused={paused || hidden} gravity={[0, -9.81, 0]}>
        <PerfProbe />
        <Lighting />
        <StreamedWorld start={route.spawn} onReadyChange={setGroundReady}>
          <Forest />
        </StreamedWorld>
        <CarController key={resetId} route={route} />
      </Physics>
    </Suspense>
  </Canvas>
    {/* Also shown when the road ahead loads too slowly and the car has to wait. */}
    {!groundReady && <LoadingWorld />}
  </>;
}
