"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { PerspectiveCamera, Quaternion, Vector3, type Group } from "three";
import { breakaway } from "../breakaway/breakControl";
import { parkingAt } from "../environment/parkingFloors";
import { inTunnel, resortPlaces } from "../environment/resortRoads";
import { routeFrame } from "../environment/route";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { cutPicture } from "../graphics/picture";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { isHunting } from "../hunt/huntControl";
import { carBody, carPlace } from "../physics/carBody";
import { drivingInput } from "../physics/useDrivingInput";
import { useGameStore } from "../stores/useGameStore";
import { charge, driftInCharge, onboardInCharge } from "./cameraCharge";
import { isDriftMode, isOnboard, type CameraMode } from "./cameraModes";
import { ClearView, type Probes } from "./clearView";
import { DriftRig } from "./driftRig";
import { GivingBack, ResetHold, turned, TURNS_OVER } from "./handover";
import { ReplayDirector } from "./roadsideShots";
import { SlideReader } from "./slideReader";
import { Spring } from "./spring";
import { useCameraStore } from "./useCameraStore";
import { probesOf } from "./worldProbes";

/** The lens of the follow camera, as in GameCanvas, and how near its picture begins. */
const USUAL_LENS = 58, NEAR = 0.1;
/** From farther away than this it does not glide, it cuts. */
const FAR = 15;
/** Seconds between two looks at where on the route the car is. */
const LOOKS = 0.5;

/** The place on the route, where somebody could stand beside the road with a camera. */
function besideRoute(car: Vector3) {
  const place = carPlace.read();
  if (!place || place.spot || routeFrame(place.distance).point.distanceTo(car) > 25) return null;
  if (parkingAt(car.x, car.y + 0.5, car.z) || resortPlaces(car.x, car.z).some(({ name, s, away }) => away < 12 && inTunnel(name, s))) return null;
  return place;
}

/** The cameras for drifting. They move with the slide of the car. CarOrbitCamera steps aside while one of them is in charge. */
export function DriftCamera({ car }: { car: RefObject<Group | null> }) {
  const { world, rapier } = useRapier();
  const still = useReducedMotion(), mode = useCameraStore(state => state.mode);
  const [parts] = useState(() => ({ reader: new SlideReader(), rig: new DriftRig(), view: new ClearView(), director: new ReplayDirector(), lens: new Spring(USUAL_LENS), back: new GivingBack(), hold: new ResetHold() }));
  const probes = useRef<Probes | null>(null);
  const now = useRef({
    /** The style that held the camera in the last frame. */
    held: null as CameraMode | null,
    /** The camera before was fixed to the car. */
    aboard: false,
    /** Seconds since the view began to turn over to another camera. */
    turning: Infinity,
    from: new Quaternion(),
    /** Where the camera last was in a drift style, and its view. */
    last: new Vector3(), seen: new Quaternion(),
    road: new Vector3(), forward: new Vector3(), rotation: new Quaternion(), at: new Vector3(),
    noRoomFor: 0, looked: Infinity, place: null as ReturnType<typeof besideRoute>,
  });

  useEffect(() => {
    const { road } = now.current;
    probes.current = probesOf({ world, rapier }, road);
  }, [world, rapier]);
  useEffect(() => {
    const reset = () => { parts.hold.ask(); };
    window.addEventListener("genting-reset-camera", reset);
    return () => {
      window.removeEventListener("genting-reset-camera", reset);
      charge.noRoom = false;
    };
  }, [parts]);

  const inCharge = () => driftInCharge({ mode, hunting: isHunting(), falling: !!breakaway.current, spins: carBody.spins, noRoom: charge.noRoom });
  const looksBack = () => drivingInput.lookBack || drivingInput.lookBackButton;

  useFrame(({ camera }, dt) => {
    const model = car.current, body = carBody.current, ask = probes.current, n = now.current, { reader, rig, view, director } = parts;
    if (!model || !body || !ask || !(camera instanceof PerspectiveCamera) || useGameStore.getState().paused) return;
    model.getWorldQuaternion(n.rotation);
    n.forward.set(0, 0, 1).applyQuaternion(n.rotation);
    const nose = Math.atan2(n.forward.x, n.forward.z), { x: vx, y: vy, z: vz } = body.linvel();
    // The road under the middle of the body.
    model.getWorldPosition(n.road);
    n.road.addScaledVector(n.forward, carBody.middle).y -= carBody.cgHeight;
    // The car was put somewhere.
    const reset = parts.hold.step(dt);
    if (reset) { reader.clear(nose); view.clear(); charge.noRoom = false; n.looked = Infinity; }
    const slide = reader.step({ nose, vx, vy, vz, grounded: useGameStore.getState().grounded }, dt);
    if (!isDriftMode(mode)) { charge.noRoom = false; n.held = null; n.aboard = isOnboard(mode); return; }

    const holds = inCharge(), far = camera.position.distanceTo(n.road) > FAR;
    let cut = false;
    if (holds && (n.held !== mode || reset)) {
      const jumps = reset || far || n.aboard || mode === "replay" || n.held === "replay";
      if (mode === "replay") director.clear();
      else if (jumps) rig.place(mode, n.road, slide);
      else if (n.held === null) rig.takeOver(camera.position, n.road, slide, camera.fov);
      if (jumps) view.clear();
      cut = jumps;
      n.turning = jumps ? Infinity : 0;
      n.from.copy(camera.quaternion);
    }
    n.aboard = false;
    n.held = holds ? mode : null;

    if (mode === "replay" && (n.looked += dt) > LOOKS) { n.looked = 0; n.place = besideRoute(n.road); }
    const { position, look, roll, fov } = mode === "replay" ? director.step(n.road, slide, n.place?.distance ?? null, n.place?.direction ?? 1, ask.free, still, dt) : rig.step(mode, n.road, slide, still, dt);
    cut ||= mode === "replay" && director.cut;
    n.at.copy(position);
    if (mode !== "replay" || director.shot.kind === "tracking") {
      if (mode === "replay" && director.cut) view.clear();
      const { floor, cabin } = carOf(useGarageStore.getState().build);
      const room = view.fit(n.at, n.road, { half: floor.half[2], wide: floor.half[0], roof: cabin.y + cabin.half[1] + carBody.cgHeight, yaw: nose }, slide.way + Math.PI, ask, dt);
      n.noRoomFor += dt;
      if (!room) { charge.noRoom = true; n.noRoomFor = 0; }
      else if (n.noRoomFor > 1) charge.noRoom = false;
    } else charge.noRoom = false;
    if (!holds || looksBack()) return;

    camera.position.copy(n.at);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    camera.rotateZ(roll);
    if (n.turning < TURNS_OVER) {
      n.turning += dt;
      n.rotation.copy(camera.quaternion);
      camera.quaternion.slerpQuaternions(n.from, n.rotation, turned(n.turning));
    }
    n.last.copy(camera.position);
    n.seen.copy(camera.quaternion);
    parts.lens.set(fov);
    if (Math.abs(camera.fov - fov) > 0.01 || camera.near !== NEAR) {
      camera.fov = fov;
      camera.near = NEAR;
      camera.updateProjectionMatrix();
    }
    if (cut) cutPicture();
  }, -1.95); // After CarOrbitCamera at -2, which has stepped aside.

  // After CarOrbitCamera has looked at the car: the view and the lens go over to it smoothly.
  useFrame(({ camera }, dt) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const n = now.current, { back } = parts, { paused } = useGameStore.getState(), holds = inCharge();
    // While the player looks back, the turn waits.
    if (paused || holds || !looksBack()) {
      const part = back.step({ holds, paused, drift: isDriftMode(mode), far: n.last.distanceTo(camera.position) > 3, dt });
      if (back.cut) { parts.lens.set(USUAL_LENS); cutPicture(); }
      else if (paused || holds) return;
      if (part < 1) {
        n.rotation.copy(camera.quaternion);
        camera.quaternion.slerpQuaternions(n.seen, n.rotation, part);
      }
    }
    if (onboardInCharge({ mode, hunting: isHunting(), falling: !!breakaway.current, spins: carBody.spins })) return;
    const fov = parts.lens.to(USUAL_LENS, 5, dt);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = Math.abs(fov - USUAL_LENS) < 0.02 ? USUAL_LENS : fov;
      camera.updateProjectionMatrix();
    }
  }, -0.85);

  return null;
}
