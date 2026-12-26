"use client";

import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls, useGLTF } from "@react-three/drei";
import { Group } from "three";
import { CarModel } from "../models/CarModel";
import { LoadBoundary } from "../models/LoadBoundary";
import { carDetail } from "../models/mergeCar";
import { useQuality } from "../graphics/useGraphicsStore";
import { carOf } from "./cars";
import type { Build } from "./catalog";
import { useGarageStore } from "./useGarageStore";

const STEER = 0.42;

function Shown({ files, build, turned, onShown }: { files: string[]; build?: Build; turned: boolean; onShown?: () => void }) {
  // Waits for the files, or fails, before anything says that the car is there.
  useGLTF(files);
  const saved = useGarageStore(state => state.build), car = carOf(build ?? saved);
  const wheels = useRef<(Group | null)[]>([]);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    // Front wheels into the bend, as in a slide.
    if (turned) for (const wheel of wheels.current.slice(0, 2)) wheel?.rotation.set(0, -STEER, 0);
    invalidate();
  }, [build, saved, turned, invalidate]);
  useEffect(() => { onShown?.(); }, [onShown]);
  return <group position={[0, car.spec.cgHeight, -car.middle]}><CarModel wheels={wheels} build={build} /></group>;
}

type Props = {
  /** The complete car with these parts. Without it, the saved car as it looks on the road. */
  build?: Build;
  /** The player can turn the car. */
  turn?: boolean;
  onShown?: () => void;
  loading?: ReactNode; failed?: ReactNode;
};

/** The car in studio light, with nothing behind it. */
export default function CarStage({ build, turn = false, onShown, loading = null, failed = null }: Props) {
  const saved = useGarageStore(state => state.build), car = carOf(build ?? saved);
  const detail = carDetail(useQuality().vegetation), files = car.files[build ? "full" : detail];
  return <Canvas dpr={[1, 1.5]} frameloop="demand" gl={{ antialias: true, alpha: true }}
    camera={turn ? { position: [4.3, 1.7, 4.9], fov: 40 } : { position: [-3.3, 0.95, 5.7], fov: 34 }} onCreated={({ camera }) => camera.lookAt(0, 0.62, 0)}>
    <ambientLight intensity={0.35} />
    <directionalLight position={[-4, 6, 5]} intensity={2.4} color="#fff1dc" />
    <directionalLight position={[5, 3, -5]} intensity={5} color="#ff6a45" />
    {/* Drawn once. Long lamps give the paint its highlights. */}
    <Environment resolution={128} frames={1}>
      <color attach="background" args={["#35211f"]} />
      <Lightformer form="rect" intensity={5} color="#fff4e6" position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[3, 9, 1]} />
      <Lightformer form="rect" intensity={3} color="#fff4e6" position={[-6, 2, 3]} rotation-y={Math.PI / 2} scale={[9, 1.2, 1]} />
      <Lightformer form="rect" intensity={6} color="#ff5a36" position={[6, 1.6, -3]} rotation-y={-Math.PI / 2} scale={[9, 2, 1]} />
      <Lightformer form="rect" intensity={1.6} color="#ffcf9e" position={[0, 1, 8]} rotation-y={Math.PI} scale={[12, 1, 1]} />
    </Environment>
    <LoadBoundary key={files[0]} files={files} retry={4000} fallback={failed}>
      <Suspense fallback={loading}><Shown files={files} build={build} turned={!turn} onShown={onShown} /></Suspense>
    </LoadBoundary>
    {turn && <OrbitControls makeDefault target={[0, 0.65, 0]} minDistance={3.5} maxDistance={9} maxPolarAngle={Math.PI / 2 - 0.03} enablePan={false} />}
  </Canvas>;
}
