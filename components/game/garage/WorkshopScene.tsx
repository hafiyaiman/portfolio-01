"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { MeshBasicMaterial, Object3D, PerspectiveCamera, type Group, type SpotLight } from "three";
import { SuhuScreen } from "../environment/SuhuScreen";
import { blobTexture, Lighting } from "../graphics/Lighting";
import { Curtain } from "../graphics/Curtain";
import { daylight } from "../graphics/nightLights";
import { CarModel } from "../models/CarModel";
import { LoadBoundary } from "../models/LoadBoundary";
import { LoadingSign } from "../ui/LoadingSign";
import { Forest } from "../world/Forest";
import { WorldCells } from "../world/StreamedWorld";
import { carOf } from "./cars";
import type { Build } from "./catalog";
import { bayRotation, besideBay, keepWorkshopCamera, workshopBay, workshopEye, workshopFocus, workshopFov } from "./workshopBay";

const initialCamera = { position: workshopEye.toArray(), near: 0.1, far: 500, fov: workshopFov(1) };

function CameraControls() {
  const camera = useThree(state => state.camera);
  const { width, height } = useThree(state => state.size);
  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || !width || !height) return;
    const fov = workshopFov(width / height) * Math.PI / 180;
    camera.setFocalLength(camera.getFilmHeight() / (2 * Math.tan(fov / 2)));
  }, [camera, width, height]);
  return <OrbitControls makeDefault target={workshopFocus} minDistance={4.6} maxDistance={11}
    minPolarAngle={0.3} maxPolarAngle={1.55} enablePan={false}
    onChange={() => {
      keepWorkshopCamera(camera.position, workshopFocus);
      camera.lookAt(workshopFocus);
    }} />;
}

function WorkLamp({ side, ahead }: { side: number; ahead: number }) {
  const light = useRef<SpotLight>(null);
  const glow = useRef<MeshBasicMaterial>(null);
  const [target] = useState(() => new Object3D());
  const stand = besideBay(side, ahead), head = besideBay(side, ahead, 2.05);
  const aim = besideBay(0, 0, 0.85);
  const direction = aim.clone().sub(head);
  const yaw = Math.atan2(direction.x, direction.z);
  const pitch = Math.atan2(-direction.y, Math.hypot(direction.x, direction.z));
  useFrame(() => {
    if (light.current) light.current.intensity = daylight.night * 195;
    glow.current?.color.setRGB(0.55 + 0.45 * daylight.night, 0.48 + 0.38 * daylight.night, 0.36 + 0.29 * daylight.night);
  });
  return <>
    <primitive object={target} position={aim} />
    <spotLight ref={light} position={head} target={target} distance={18} angle={0.57} penumbra={0.6}
      intensity={0} color="#ffe2b9" layers-mask={3} />
    <group position={stand} rotation-y={yaw}>
      <mesh position-y={1}>
        <cylinderGeometry args={[0.027, 0.045, 2, 10]} />
        <meshStandardMaterial color="#42474a" roughness={0.78} />
      </mesh>
      {[0, 2 * Math.PI / 3, 4 * Math.PI / 3].map(angle =>
        <group key={angle} rotation-y={angle}>
          <mesh position={[0, 0.12, 0.27]} rotation-x={0.32}>
            <boxGeometry args={[0.055, 0.05, 0.58]} />
            <meshStandardMaterial color="#2f3538" />
          </mesh>
        </group>)}
      <group position-y={2.05} rotation-x={pitch}>
        <mesh>
          <boxGeometry args={[0.47, 0.29, 0.16]} />
          <meshStandardMaterial color="#3b4042" />
        </mesh>
        <mesh position-z={0.085}>
          <planeGeometry args={[0.37, 0.21]} />
          <meshBasicMaterial ref={glow} color="#9e8c72" />
        </mesh>
      </group>
    </group>
  </>;
}

function ParkedCar({ build }: { build: Build }) {
  const wheels = useRef<(Group | null)[]>([]);
  const car = carOf(build);
  const [shadow] = useState(blobTexture);
  useEffect(() => () => shadow.dispose(), [shadow]);
  return <group position={workshopBay} quaternion={bayRotation}>
    <mesh rotation-x={-Math.PI / 2} position-y={0.035} renderOrder={1}>
      <planeGeometry args={[2.9, 5.5]} />
      <meshBasicMaterial map={shadow} transparent opacity={0.57} depthWrite={false}
        polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
    <group position={[0, car.spec.cgHeight, -car.middle]}>
      <CarModel build={build} wheels={wheels} outdoors />
    </group>
  </group>;
}

/** Tells once that everything beside it, inside the same Suspense, has loaded. */
function Arrived({ tell }: { tell: () => void }) {
  useEffect(tell, [tell]);
  return null;
}

/** Milliseconds. On a very slow connection the car is shown before its surroundings. */
const LONGEST_WAIT = 20_000;

export function WorkshopScene({ build, loading, failed }: { build: Build; loading: ReactNode; failed: ReactNode }) {
  const [placeReady, setPlaceReady] = useState(false);
  const [carHere, setCarHere] = useState(false), [placeHere, setPlaceHere] = useState(false), [late, setLate] = useState(false);
  const [curtain, setCurtain] = useState<"loading" | "drawing" | "open">("loading");
  const [tell] = useState(() => ({
    car: () => setCarHere(true), place: () => setPlaceHere(true), noPlace: () => setLate(true),
    draw: () => setCurtain("drawing"), open: () => setCurtain("open"),
  }));
  const files = carOf(build).files.full;
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LONGEST_WAIT);
    return () => clearTimeout(timer);
  }, []);
  return <><Canvas shadows="percentage" dpr={[1, 1.5]} gl={{ antialias: true, alpha: false }}
    camera={initialCamera}
    onCreated={({ camera }) => camera.lookAt(workshopFocus)}
    fallback={<p role="status">WebGL is unavailable. Enable hardware acceleration and reload.</p>}>
    <LoadBoundary files={[]} fallback={<hemisphereLight intensity={1.6} />}>
      <Lighting anchor={workshopBay} waiting={curtain === "loading"} />
    </LoadBoundary>
    <CameraControls />
    {curtain !== "open" && <Curtain loaded={late || (carHere && placeHere && placeReady)} onDraw={tell.draw} onOpen={tell.open} />}
    <WorkLamp side={-4.8} ahead={2.7} />
    <WorkLamp side={5.5} ahead={1.5} />
    {!placeReady && <group position={workshopBay} quaternion={bayRotation}>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.09} receiveShadow>
        <planeGeometry args={[36, 36]} />
        <meshStandardMaterial color="#272b2d" roughness={0.97} />
      </mesh>
    </group>}
    <LoadBoundary key={files[0]} files={files} retry={4000} fallback={<>{failed}<Arrived tell={tell.car} /></>}>
      <Suspense fallback={loading}><ParkedCar build={build} /><Arrived tell={tell.car} /></Suspense>
    </LoadBoundary>
    <LoadBoundary files={[]} fallback={<Arrived tell={tell.noPlace} />}>
      <Suspense fallback={null}>
        <WorldCells start={workshopBay} onReadyChange={setPlaceReady}>
          {/* Not in the air, if the ground is late. */}
          <group visible={placeReady}>
            <SuhuScreen />
            <LoadBoundary files={[]} fallback={<Arrived tell={tell.place} />}><Suspense fallback={null}><Forest distanceLimit={400} /><Arrived tell={tell.place} /></Suspense></LoadBoundary>
          </group>
        </WorldCells>
      </Suspense>
    </LoadBoundary>
  </Canvas>
    {curtain !== "open" && <LoadingSign>Opening the workshop...</LoadingSign>}
  </>;
}
