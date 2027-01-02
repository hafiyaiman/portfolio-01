"use client";
// @refresh reset

import { LoadingSign } from "./ui/LoadingSign";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { nearestRoute } from "./environment/route";
import { carOf } from "./garage/cars";
import { useGarageStore } from "./garage/useGarageStore";
import { AwasCameras } from "./awas/AwasCameras";
import { RoadBillboards } from "./environment/RoadBillboards";
import { CableCars } from "./environment/CableCars";
import { RoofCircuit } from "./environment/RoofCircuit";
import { SuhuScreen } from "./environment/SuhuScreen";
import { TollGates } from "./environment/TollGates";
import { Memorials } from "./breakaway/Memorials";
import { Wreckage } from "./breakaway/Wreckage";
import { RemoteCars } from "./multiplayer/RemoteCars";
import { StateSender } from "./multiplayer/StateSender";
import { LocalCarEmote } from "./ui/CarEmotes";
import { inRoom, useRoomStore } from "./multiplayer/useRoomStore";
import { sendChase } from "./multiplayer/connection";
import { CarController } from "./physics/CarController";
import { PHYSICS_DT } from "./physics/driftMath";
import { spawnFrame } from "./physics/spawnFrame";
import { TandemDirector } from "./tandem/TandemDirector";
import { HuntDirector } from "./hunt/HuntDirector";
import { PackField } from "./packs/PackField";
import { FinishLine } from "./race/FinishLine";
import { RaceDirector } from "./race/RaceDirector";
import { RaceBarriers } from "./race/RaceBarriers";
import { useGameStore } from "./stores/useGameStore";
import { Curtain } from "./graphics/Curtain";
import { FrameDriver } from "./graphics/FrameDriver";
import { Lighting } from "./graphics/Lighting";
import { PerfProbe } from "./graphics/PerfProbe";
import { Picture } from "./graphics/PictureView";
import { Forest } from "./world/Forest";
import { StreamedWorld } from "./world/StreamedWorld";
import { useChaseStore } from "./chase/useChaseStore";
import { policeBuild } from "./chase/chaseCars";
import { EscapeGate } from "./chase/EscapeGate";
import { CaptureImpactReplay, ImpactReplay } from "./chase/ImpactReplay";
import type { PursuitImpacts } from "./chase/chaseImpact";
import { BustCamera } from "./chase/BustCamera";

/** Milliseconds that the picture waits for the farther road, once the car could go. */
const LONGEST_WAIT = 4000;
/** Once the grid has collision, a pursuit can finish warming distant scenery during its countdown. */
const CHASE_CURTAIN_LIMIT = 9000;

function LoadingWorld({ full }: { full: boolean }) {
  const { name } = carOf(useGarageStore(state => state.build));
  // LoadingManager can publish synchronously during useGLTF's render. Keep this
  // message independent of its progress store to avoid cross-render updates.
  return <LoadingSign full={full}>Loading the mountain and the {name}...</LoadingSign>;
}

export default function GameCanvas() {
  const paused = useGameStore((state) => state.paused);
  const status = useRoomStore((state) => state.status);
  const together = inRoom(status);
  const resetId = useGameStore((state) => state.resetId);
  const start = useGameStore((state) => state.runStart);
  const resumeAt = useGameStore((state) => state.resumeAt);
  const slot = useRoomStore(state => state.slot);
  const bustScene = useChaseStore(state => state.scene);
  const round = useChaseStore(({ view, dismissed }) => view && view.phase !== "lobby" && view.id !== dismissed &&
    view.drivers.some(driver => driver.slot === slot && driver.outcome !== "left") ? view.id : 0);
  const loadingGrid = useChaseStore(state => state.view?.phase === "countdown" && state.view.staging);
  const pursuing = useChaseStore(({ view }) => view?.phase === "running" &&
    view.drivers.some(driver => driver.slot === slot && driver.outcome === "driving"));
  const pursuitImpacts = useMemo<PursuitImpacts | undefined>(() => round ? { last: null, major: null } : undefined, [round]);
  const replay = useRef<HTMLElement>(null);
  const pursuit = useMemo(() => {
    const match = useChaseStore.getState().view, driver = match?.drivers.find(driver => driver.slot === slot);
    if (!round || !driver || !match) return null;
    const distance = match.phase === "countdown" ? driver.grid : driver.at;
    return { distance, direction: 1 as const, police: driver.role === "police" };
  }, [round, slot]);
  const route = useMemo(() => ({ ...spawnFrame(start, pursuit ?? resumeAt), nearestFrame: nearestRoute }), [start, resumeAt, pursuit]);
  const [hidden, setHidden] = useState(false);
  const [groundReady, setGroundReady] = useState(false);
  const [curtain, setCurtain] = useState<"loading" | "drawing" | "open">("loading"), seen = curtain === "open";
  const [viewReady, setViewReady] = useState(false);
  const [lift] = useState(() => ({ view: () => setViewReady(true), draw: () => setCurtain("drawing"), open: () => setCurtain("open") }));
  useEffect(() => {
    if (!groundReady) return;
    const timer = setTimeout(lift.view, LONGEST_WAIT);
    return () => clearTimeout(timer);
  }, [groundReady, lift]);
  useEffect(() => {
    if (!pursuit || !groundReady || seen) return;
    const timer = setTimeout(lift.open, CHASE_CURTAIN_LIMIT);
    return () => clearTimeout(timer);
  }, [pursuit, groundReady, seen, lift]);
  useEffect(() => {
    if (pursuit && loadingGrid && seen && groundReady && status === "joined") sendChase({ t: "chase-grid", id: round });
  }, [pursuit, loadingGrid, seen, groundReady, status, round]);
  useLayoutEffect(() => {
    useGameStore.setState({ loading: !seen });
    // Whoever left while it loaded finds the car waiting. Measurements run without the focus.
    if (seen && !document.hasFocus() && !new URLSearchParams(window.location.search).has("perf")) useGameStore.getState().setPaused(true);
  }, [seen]);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  // Friends keep driving behind the menu, only this car stands still.
  const live = !hidden && (!paused || together);
  const replayImpacts = pursuing && seen && live && !paused ? pursuitImpacts : undefined;
  // FrameDriver draws every driving frame and sets the resolution. Zero keeps
  // React Three Fiber from resetting that resolution on each render.
  return <><Canvas dpr={0} shadows="percentage" frameloop={live || hidden ? "never" : "demand"} camera={{ fov: 58, near: 0.1, far: 750 }} gl={{ antialias: false, powerPreference: "high-performance" }} fallback={<div className="p-12 text-white">WebGL is unavailable. Enable hardware acceleration and reload.</div>}>
    <FrameDriver driving={live} />
    <Picture waiting={!seen} />
    {replayImpacts && <CaptureImpactReplay key={round} impacts={replayImpacts} output={replay} />}
    {!seen && <Curtain loaded={groundReady && viewReady} onDraw={lift.draw} onOpen={lift.open} />}
    <Suspense fallback={null}>
      {/* Physics/interpolation must finish before the follow camera (-2) and controls (-1). */}
      <Physics updatePriority={-3} timeStep={PHYSICS_DT} paused={paused || hidden} gravity={[0, -9.81, 0]}>
        <PerfProbe />
        <Lighting waiting={curtain === "loading"} />
        <StreamedWorld start={route.spawn} onReadyChange={setGroundReady} onComplete={lift.view}>
          <Forest />
          <TollGates />
          <SuhuScreen />
          <RoofCircuit />
          <CableCars />
          <RoadBillboards />
          <AwasCameras />
          <FinishLine />
          <EscapeGate />
          <PackField />
          <Memorials />
          <Wreckage />
        </StreamedWorld>
        <CarController key={pursuit ? String(round) + ":" + slot : resetId} route={route} buildOverride={pursuit?.police ? policeBuild : undefined} impacts={pursuing ? pursuitImpacts : undefined} />
        <RaceDirector />
        <RaceBarriers />
        <HuntDirector />
        <TandemDirector />
        <StateSender />
        <RemoteCars />
        {bustScene && <BustCamera key={bustScene.round} scene={bustScene} />}
        <LocalCarEmote />
      </Physics>
    </Suspense>
  </Canvas>
    {replayImpacts && <ImpactReplay key={round} output={replay} />}
    {/* Also shown when the road ahead loads too slowly and the car has to wait. */}
    {(!seen || !groundReady) && <LoadingWorld full={!seen} />}
  </>;
}
