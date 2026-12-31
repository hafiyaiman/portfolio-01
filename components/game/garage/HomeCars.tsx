"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { CanvasTexture, Vector3, type CatmullRomCurve3, type Group, type PerspectiveCamera } from "three";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { CarModel } from "../models/CarModel";
import { LoadBoundary } from "../models/LoadBoundary";
import { mountsOf } from "../physics/vehicle";
import { carOf, type Car } from "./cars";
import type { Build } from "./catalog";
import { ARRIVE, arriving, homeRoad, LEAVE, leaving } from "./homeRoad";

/** Longest step in seconds. Preparing a new car stalls the page, and the car must not jump ahead for it. */
const STEP = 1 / 15;

type Way = { road: CatmullRomCurve3; length: number };

/** The way along the photo's road. The canvas covers the whole photo, so that nothing cuts a car off, and the camera is aimed so that a parked car fills `[data-car-place]`. */
function useHomeRoad() {
  const { gl, camera, size, invalidate } = useThree();
  const [way, setWay] = useState<Way>();
  useLayoutEffect(() => {
    const photo = gl.domElement.closest<HTMLElement>("[data-home-photo]"), place = photo?.querySelector<HTMLElement>("[data-car-place]");
    if (!photo || !place) return;
    const measure = () => {
      const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = place;
      const screen = { left: 0, top: 0, width: photo.offsetWidth, height: photo.offsetHeight };
      if (!width || !height || !screen.width || !screen.height) return;
      const view = camera as PerspectiveCamera;
      view.setViewOffset(width, height, -left, -top, screen.width, screen.height);
      const x = parseFloat(getComputedStyle(photo).backgroundPositionX) / 100;
      const road = homeRoad(screen, screen, view, { x, y: 0.5 });
      setWay({ road, length: road.getLength() });
      invalidate();
    };
    measure();
    // The race menu moves the place without resizing the canvas.
    const observer = new ResizeObserver(measure);
    observer.observe(place);
    return () => observer.disconnect();
  }, [gl, camera, size, invalidate]);
  return way;
}

/** Metres that the shadow's picture reaches past the car, and its pixels to a metre. */
const EDGE = 0.7, DOTS = 48;

/** The soft dark ground under a car. It is part of the car: ContactShadows only works for one that stands at the origin. */
function Shadow({ car: { floor, spec, middle } }: { car: Car }) {
  const x = floor.half[0] + EDGE, z = floor.half[2] + EDGE;
  const picture = useMemo(() => {
    const canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!;
    canvas.width = Math.round(x * 2 * DOTS);
    canvas.height = Math.round(z * 2 * DOTS);
    // Only the blurred shadow of each block lands in the picture, the block itself is drawn beside it.
    const block = (cx: number, cz: number, halfX: number, halfZ: number, blur: number, dark: number) => {
      pen.shadowColor = `rgb(12 12 14 / ${dark})`;
      pen.shadowBlur = blur * DOTS;
      pen.shadowOffsetX = canvas.width * 2;
      pen.fillRect((cx - halfX + x) * DOTS - canvas.width * 2, (cz - halfZ + z) * DOTS, halfX * 2 * DOTS, halfZ * 2 * DOTS);
    };
    block(0, 0, floor.half[0], floor.half[2], 0.55, 0.85);
    block(0, 0, floor.half[0] - 0.12, floor.half[2] - 0.15, 0.3, 0.6);
    for (const [wheelX, , wheelZ] of mountsOf(spec)) block(wheelX, wheelZ - middle, 0.12, 0.2, 0.12, 0.8);
    return new CanvasTexture(canvas);
  }, [floor, spec, middle, x, z]);
  useEffect(() => () => picture.dispose(), [picture]);
  // Laid flat, the top of the picture points backwards, as in the drawing above.
  return <mesh position={[0, 0.005, 0]} rotation-x={-Math.PI / 2}>
    <planeGeometry args={[x * 2, z * 2]} />
    <meshBasicMaterial map={picture} transparent depthWrite={false} toneMapped={false} />
  </mesh>;
}

function HomeCar({ id, build, way: { road, length }, leaves, onGone }: { id: number; way: Way; build: Build; leaves: boolean; onGone: (id: number) => void }) {
  const car = carOf(build);
  useGLTF(car.files.full);
  const still = useReducedMotion();
  const invalidate = useThree(state => state.invalidate);
  const place = useRef<Group>(null), wheels = useRef<(Group | null)[]>([]);
  const drive = useRef({ time: 0, at: 0, left: 0, from: 0, spot: new Vector3(), ahead: new Vector3() });

  // The canvas only draws on demand: a new order, road or build starts it again.
  useEffect(() => {
    drive.current.from = drive.current.at;
    // Not on the road yet, so nobody would see it go.
    if (leaves && (still || !drive.current.at)) onGone(id);
    else invalidate();
  }, [leaves, still, id, onGone, invalidate]);
  useEffect(() => { invalidate(); }, [road, build, invalidate]);

  useFrame((_, delta) => {
    const group = place.current, d = drive.current;
    if (!group) return;
    const step = Math.min(delta, STEP), before = d.at;
    if (leaves) {
      d.left += step / LEAVE;
      d.at = leaving(d.from, length, d.left);
      if (d.left >= 1) return onGone(id);
    } else {
      d.time = still ? 1 : Math.min(d.time + step / ARRIVE, 1);
      d.at = length * arriving(d.time);
    }
    const share = Math.min(d.at / length, 1), past = Math.max(d.at - length, 0);
    road.getPointAt(share, d.spot);
    road.getTangentAt(share, d.ahead);
    const heading = Math.atan2(d.ahead.x, d.ahead.z);
    group.position.copy(d.spot).addScaledVector(d.ahead, past);
    group.rotation.y = heading;
    // The front wheels point where the road goes one wheelbase further on.
    road.getTangentAt(Math.min(share + 2.5 / length, 1), d.ahead);
    const steer = Math.atan2(d.ahead.x, d.ahead.z) - heading;
    wheels.current.forEach((wheel, index) => {
      if (!wheel) return;
      wheel.rotation.y = index < 2 ? steer : 0;
      if (wheel.children[0]) wheel.children[0].rotation.x += Math.max(d.at - before, 0) / car.spec.radius;
    });
    if (leaves || d.time < 1) invalidate();
  });

  return <group ref={place}>
    <group position={[0, car.spec.cgHeight, -car.middle]}><CarModel wheels={wheels} build={build} /></group>
    <Shadow car={car} />
  </group>;
}

/** Milliseconds without another choice before the next car sets off. Going quickly through the cars must not load and draw each of them. */
const SETTLE = 350;

/** The chosen car on the road of the home photo. It drives in from the bend, and another choice sends it off past the camera. */
export function HomeCars({ build }: { build: Build }) {
  const way = useHomeRoad(), ids = useRef(0);
  const [cars, setCars] = useState([{ id: 0, build, leaves: false }]);
  const last = cars.at(-1), missing = !last || last.leaves;
  if (!missing && last.build !== build) setCars([...cars.slice(0, -1), last.build.car === build.car ? { ...last, build } : { ...last, leaves: true }]);
  useEffect(() => {
    if (!missing) return;
    const timer = setTimeout(() => setCars(cars => [...cars, { id: ++ids.current, build, leaves: false }]), SETTLE);
    return () => clearTimeout(timer);
  }, [missing, build]);
  const gone = useCallback((id: number) => setCars(cars => cars.filter(car => car.id !== id)), []);
  return way && cars.map(({ id, build, leaves }) => {
    const files = carOf(build).files.full;
    return <LoadBoundary key={id} files={files} retry={4000}>
      <Suspense fallback={null}><HomeCar id={id} way={way} build={build} leaves={leaves} onGone={gone} /></Suspense>
    </LoadBoundary>;
  });
}
