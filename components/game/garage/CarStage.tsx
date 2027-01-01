"use client";

import { Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls, useGLTF } from "@react-three/drei";
import { Group } from "three";
import { CarModel } from "../models/CarModel";
import { LoadBoundary } from "../models/LoadBoundary";
import { carDetail } from "../models/mergeCar";
import { useQuality } from "../graphics/useGraphicsStore";
import { carOf } from "./cars";
import type { Build, CarId } from "./catalog";
import { HomeCars } from "./HomeCars";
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

/** Lamps around the car, softer and cooler for one that stands on the road of the home photo. */
export function StudioLight({ road = false }: { road?: boolean }) {
  return <>
    <ambientLight intensity={road ? 0.26 : 0.35} />
    <directionalLight position={[-4, 6, 5]} intensity={road ? 1.2 : 2.4} color={road ? "#d9e9ff" : "#fff1dc"} />
    <directionalLight position={[5, 3, -5]} intensity={3.6} color="#ffd7a0" />
    {/* Drawn once. Long lamps give the paint its highlights. */}
    <Environment resolution={128} frames={1}>
      <color attach="background" args={["#2a3b44"]} />
      <Lightformer form="rect" intensity={road ? 3 : 5} color={road ? "#d9e9ff" : "#fff4e6"} position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[3, 9, 1]} />
      <Lightformer form="rect" intensity={road ? 1.4 : 3} color="#fff4e6" position={[-6, 2, 3]} rotation-y={Math.PI / 2} scale={[9, 1.2, 1]} />
      <Lightformer form="rect" intensity={3} color="#ffd7a0" position={[6, 1.6, -3]} rotation-y={-Math.PI / 2} scale={[9, 2, 1]} />
      <Lightformer form="rect" intensity={1.6} color="#ffcf9e" position={[0, 1, 8]} rotation-y={Math.PI} scale={[12, 1, 1]} />
    </Environment>
  </>;
}

type Props = {
  /** The complete car with these parts. Without it, the saved car as it looks on the road. */
  build?: Build;
  /** The car on the road of the home photo, which drives in and out as this changes. */
  previewCar?: CarId;
  /** The player can turn the car. */
  turn?: boolean;
  onShown?: () => void;
  loading?: ReactNode; failed?: ReactNode;
};

/** The car in studio light, with nothing behind it. */
export default function CarStage({ build, previewCar, turn = false, onShown, loading = null, failed = null }: Props) {
  const saved = useGarageStore(state => state.build);
  const preview = useMemo(() => previewCar === saved.car ? saved : previewCar ? { ...saved, car: previewCar } : undefined, [previewCar, saved]);
  const displayed = build ?? preview;
  const car = carOf(displayed ?? saved);
  const detail = carDetail(useQuality().vegetation), files = car.files[displayed ? "full" : detail];
  const camera = previewCar
    ? { position: [-4.2, 1.72, 5.9] as const, fov: 32 }
    : turn ? { position: [4.3, 1.7, 4.9] as const, fov: 44 } : { position: [-3.3, 0.95, 5.7] as const, fov: 34 };
  return <Canvas dpr={[1, 1.5]} frameloop="demand" gl={{ antialias: true, alpha: true }}
    camera={{ ...camera, manual: !!previewCar }} onCreated={({ camera }) => camera.lookAt(0, previewCar ? 0.68 : 0.62, 0)}>
    <StudioLight road={!!previewCar} />
    {previewCar && displayed ? <HomeCars build={displayed} /> :
      <LoadBoundary key={files[0]} files={files} retry={4000} fallback={failed}>
        <Suspense fallback={loading}>
          <Shown files={files} build={displayed} turned={!turn} onShown={onShown} />
          {turn && <ContactShadows frames={1} position={[0, -0.015, 0]} scale={[5.5, 6.5]} far={1.8} blur={2.2} opacity={0.94} color="#101010" resolution={256} />}
        </Suspense>
      </LoadBoundary>}
    {turn && <OrbitControls makeDefault target={[0, 0.65, 0]} minDistance={3.5} maxDistance={9} maxPolarAngle={Math.PI / 2 - 0.03} enablePan={false} />}
  </Canvas>;
}
