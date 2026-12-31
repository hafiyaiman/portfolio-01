"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { Environment, Html, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import type { Group, PointLight } from "three";
import { yardGround } from "../environment/hotelDrive";
import { BAYS } from "../environment/papanSuhu";
import { SuhuScreen } from "../environment/SuhuScreen";
import { blobTexture, Lighting } from "../graphics/Lighting";
import { daylight } from "../graphics/nightLights";
import { CarModel } from "../models/CarModel";
import { LoadBoundary } from "../models/LoadBoundary";
import { Forest } from "../world/Forest";
import { StreamedWorld } from "../world/StreamedWorld";
import { carOf } from "./cars";
import type { Build } from "./catalog";
import styles from "./Garage.module.css";

// A marked bay opposite the sign, with the front open towards the aisle.
const BAY = BAYS.reduce((closest, bay) =>
  Math.hypot(bay.x - 876.3, bay.z + 1507.6) < Math.hypot(closest.x - 876.3, closest.z + 1507.6) ? bay : closest);
export const WORKSHOP_HEIGHT = yardGround(BAY.x, BAY.z);
const YAW = Math.atan2(BAY.ax, BAY.az);
const TARGET: [number, number, number] = [BAY.x, WORKSHOP_HEIGHT + 2.28, BAY.z];
const CAMERA: [number, number, number] = [
  BAY.x + BAY.ax * 6.4 + BAY.az * 2.4,
  WORKSHOP_HEIGHT + 1.85,
  BAY.z + BAY.az * 6.4 - BAY.ax * 2.4,
];

function CarInBay({ build }: { build: Build }) {
  const { spec, middle } = carOf(build), wheels = useRef<(Group | null)[]>([]);
  const [shadow] = useState(blobTexture);
  useEffect(() => () => shadow.dispose(), [shadow]);
  return <group position={[BAY.x, WORKSHOP_HEIGHT, BAY.z]} rotation={[0, YAW, 0]}>
    <group position={[0, spec.cgHeight, -middle]}>
      <CarModel build={build} wheels={wheels} />
    </group>
    <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <planeGeometry args={[3.05, 5.65]} />
      <meshBasicMaterial map={shadow} transparent opacity={0.64} color="#090d12" depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  </group>;
}

function WorkLamps() {
  const key = useRef<PointLight>(null), fill = useRef<PointLight>(null);
  useFrame(() => {
    if (key.current) key.current.intensity = 52 * daylight.night;
    if (fill.current) fill.current.intensity = 31 * daylight.night;
  });
  return <>
    <pointLight ref={key} position={[BAY.x + 2.7, WORKSHOP_HEIGHT + 2.5, BAY.z + 3.1]} color="#ffe4bb" distance={12} />
    <pointLight ref={fill} position={[BAY.x - 2.6, WORKSHOP_HEIGHT + 2.2, BAY.z - 0.7]} color="#e0eaff" distance={10} />
  </>;
}

function IdleFrames() {
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) invalidate(); }, 33);
    return () => clearInterval(timer);
  }, [invalidate]);
  return null;
}

function Message({ text }: { text: string }) {
  return <Html position={[BAY.x, WORKSHOP_HEIGHT + 0.7, BAY.z]} center><p className={styles.message} role="status">{text}</p></Html>;
}

export function WorkshopStage({ build }: { build: Build }) {
  const [ready, setReady] = useState(false), car = carOf(build);
  return <Canvas dpr={[1, 1.5]} frameloop="demand" camera={{ position: CAMERA, fov: 47, near: 0.15, far: 600 }}
    onCreated={({ camera }) => camera.lookAt(...TARGET)}>
    <IdleFrames />
    <color attach="background" args={["#161c24"]} />
    <hemisphereLight args={["#ebf0ff", "#242123", 0.45]} />
    <WorkLamps />
    <Environment resolution={64} frames={1}>
      <color attach="background" args={["#273747"]} />
      <Lightformer intensity={3} color="#ffe9d0" position={[3, 4, 4]} scale={[2, 4, 1]} />
      <Lightformer intensity={2} color="#d7e8ff" position={[-4, 3, -2]} scale={[3, 2, 1]} />
    </Environment>
    {!ready && <mesh position={[BAY.x, WORKSHOP_HEIGHT - 0.13, BAY.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[30, 30]} /><meshStandardMaterial color="#292c2d" />
    </mesh>}
    <LoadBoundary files={[]} fallback={<Message text="The car park could not load." />}>
      <Suspense fallback={null}>
        <Physics paused colliders={false}>
          <Lighting workshopHeight={WORKSHOP_HEIGHT} />
          <group visible={ready}>
            <StreamedWorld start={BAY} visualOnly viewLimit={400} onReadyChange={setReady}>
              <SuhuScreen workshop />
              <Suspense fallback={null}><Forest viewLimit={400} /></Suspense>
            </StreamedWorld>
          </group>
        </Physics>
      </Suspense>
    </LoadBoundary>
    <LoadBoundary key={car.id} files={car.files.full} retry={4000} fallback={<Message text="The car could not load. Trying again." />}>
      <Suspense fallback={<Message text="Loading the car…" />}><CarInBay build={build} /></Suspense>
    </LoadBoundary>
    <OrbitControls makeDefault target={TARGET} minDistance={3.8} maxDistance={9}
      maxPolarAngle={Math.PI / 2 - 0.015} enablePan={false} />
  </Canvas>;
}
