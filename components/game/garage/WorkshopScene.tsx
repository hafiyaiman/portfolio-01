"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Object3D, PerspectiveCamera, type Group } from "three";
import type { OrbitControls as Orbit } from "three-stdlib";
import { SuhuScreen } from "../environment/SuhuScreen";
import { blobTexture, Lighting } from "../graphics/Lighting";
import { Curtain } from "../graphics/Curtain";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { CarModel } from "../models/CarModel";
import { LoadBoundary } from "../models/LoadBoundary";
import { LoadingSign } from "../ui/LoadingSign";
import { Poster } from "../ui/Poster";
import { Forest } from "../world/Forest";
import { WorldCells } from "../world/StreamedWorld";
import { carOf } from "./cars";
import type { Build } from "./catalog";
import { bayRotation, besideBay, keepWorkshopCamera, workshopBay, workshopEye, workshopFocus, workshopFov, workshopTime } from "./workshopBay";
import styles from "./Garage.module.css";

const initialCamera = { position: workshopEye.toArray(), near: 0.1, far: 500, fov: workshopFov(1) };

function CameraControls() {
  const camera = useThree(state => state.camera);
  const { width, height } = useThree(state => state.size);
  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || !width || !height) return;
    const fov = workshopFov(width / height) * Math.PI / 180;
    camera.setFocalLength(camera.getFilmHeight() / (2 * Math.tan(fov / 2)));
    // The dock covers the lower end of a tall narrow screen, so the car stands higher there.
    camera.setViewOffset(width, height, 0, height * (width <= 730 && height > width ? 0.07 : 0.01), width, height);
  }, [camera, width, height]);
  const orbit = useRef<Orbit>(null);
  const still = useReducedMotion();
  // Without a mouse, V goes round the car in steps.
  useEffect(() => {
    const turn = (event: KeyboardEvent) => {
      if (event.code !== "KeyV" || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement) return;
      orbit.current?.setAzimuthalAngle(orbit.current.getAzimuthalAngle() + Math.PI / 4);
    };
    window.addEventListener("keydown", turn);
    return () => window.removeEventListener("keydown", turn);
  }, []);
  return <OrbitControls ref={orbit} makeDefault enableDamping={!still} target={workshopFocus} minDistance={4.6} maxDistance={11}
    minPolarAngle={0.3} maxPolarAngle={1.55} enablePan={false}
    onChange={() => {
      keepWorkshopCamera(camera.position, workshopFocus);
      camera.lookAt(workshopFocus);
    }} />;
}

/** Light on the car, from where no lamp stands in the way of the camera. It casts no shadow: every shader of the scene would have to be made again for one. */
function ShowLight({ side, ahead, height, power, color }: { side: number; ahead: number; height: number; power: number; color: string }) {
  const [target] = useState(() => new Object3D());
  return <>
    <primitive object={target} position={besideBay(0, 0, 0.6)} />
    <spotLight position={besideBay(side, ahead, height)} target={target} distance={18} angle={0.57} penumbra={0.9}
      intensity={power} color={color} layers-mask={3} />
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

type WorkshopProps = { build: Build; loading: ReactNode; failed: ReactNode };

export function WorkshopScene(props: WorkshopProps) {
  const [supported] = useState(() => {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(context);
  });
  if (!supported) return <>
    <Poster />
    <p className={styles.unavailable} role="status">WebGL is unavailable. Enable hardware acceleration and reload to preview your car.</p>
  </>;
  return <WorkshopCanvas {...props} />;
}

function WorkshopCanvas({ build, loading, failed }: WorkshopProps) {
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
      <Lighting anchor={workshopBay} waiting={curtain === "loading"} timeOverride={workshopTime} />
    </LoadBoundary>
    <CameraControls />
    {curtain !== "open" && <Curtain loaded={late || (carHere && placeHere && placeReady)} onDraw={tell.draw} onOpen={tell.open} />}
    <ShowLight side={-4.5} ahead={5.5} height={4.2} power={170} color="#ffd9a8" />
    <ShowLight side={-3.5} ahead={-5.5} height={3.6} power={150} color="#ffb061" />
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
    {curtain !== "open" && <><Poster /><LoadingSign full={false}>Loading the car preview...</LoadingSign></>}
  </>;
}
