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
import { charge, driftInCharge } from "./cameraCharge";
import { isDriftMode, type CameraMode } from "./cameraModes";
import { ClearView, type Probes } from "./clearView";
import { DriftRig } from "./driftRig";
import { ReplayDirector } from "./roadsideShots";
import { SlideReader } from "./slideReader";
import { Spring } from "./spring";
import { keepInTunnel } from "./tunnelView";
import { useCameraStore } from "./useCameraStore";

/** The lens of the follow camera, as in GameCanvas, and how near its picture begins. */
const USUAL_LENS = 58, NEAR = 0.1;
/** Seconds in which the view turns over from one camera to the next. */
const TURNS_OVER = 0.8;
/** From farther away than this it does not glide, it cuts. */
const FAR = 15;
/** Rails are lower than this. What still stands in the way so high over the road is a wall, a roof or a building. */
const OVER_RAILS = 3.2;
/** Seconds between two looks at where on the route the car is. */
const LOOKS = 0.5;

type Physics = Pick<ReturnType<typeof useRapier>, "world" | "rapier">;
/** Dividers and walls slide; the ground grips. StreamedWorld gives them their friction. */
const grips = (collider: { friction(): number }) => collider.friction() >= 0.5;

/** Asks the collision world. `road` is the height of the road under the car. */
function probesOf({ world, rapier }: Physics, road: { y: number }): Probes {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), fixed = rapier.QueryFilterFlags.EXCLUDE_DYNAMIC;
  const cast = (x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number, ground: boolean) => {
    Object.assign(ray.origin, { x, y, z });
    Object.assign(ray.dir, { x: dx, y: dy, z: dz });
    return world.castRay(ray, far, true, fixed, undefined, undefined, undefined, ground ? grips : undefined);
  };
  return {
    ground(x, y, z) {
      const hit = cast(x, y + 1.5, z, 0, -1, 0, 60, true);
      return hit && y + 1.5 - hit.timeOfImpact;
    },
    free(from, to) {
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      // The direction is the whole way, so the time of impact is the share of it.
      let hit = cast(from.x, from.y, from.z, dx, dy, dz, 1, false);
      if (hit && !grips(hit.collider) && !cast(from.x, road.y + OVER_RAILS, from.z, dx, 0, dz, 1, false)) hit = cast(from.x, from.y, from.z, dx, dy, dz, 1, true);
      return hit ? hit.timeOfImpact : 1;
    },
    tunnel: keepInTunnel,
  };
}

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
  const [parts] = useState(() => ({ reader: new SlideReader(), rig: new DriftRig(), view: new ClearView(), director: new ReplayDirector(), lens: new Spring(USUAL_LENS) }));
  const probes = useRef<Probes | null>(null);
  const now = useRef({
    /** The car was put somewhere. */
    reset: true,
    /** The style that held the camera in the last frame. */
    held: null as CameraMode | null,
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
    const reset = () => { now.current.reset = true; };
    window.addEventListener("genting-reset-camera", reset);
    return () => {
      window.removeEventListener("genting-reset-camera", reset);
      charge.noRoom = false;
    };
  }, []);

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
    if (n.reset) { reader.clear(nose); view.clear(); charge.noRoom = false; n.looked = Infinity; }
    const slide = reader.step({ nose, vx, vy, vz, grounded: useGameStore.getState().grounded }, dt);
    if (!isDriftMode(mode)) { charge.noRoom = false; n.reset = false; n.held = null; return; }

    const holds = inCharge(), far = camera.position.distanceTo(n.road) > FAR;
    let cut = false;
    if (holds && (n.held !== mode || n.reset)) {
      const jumps = n.reset || far || mode === "replay" || n.held === "replay";
      if (mode === "replay") director.clear();
      else if (jumps) rig.place(mode, n.road, slide);
      else if (n.held === null) rig.takeOver(camera.position, n.road, slide, camera.fov);
      if (jumps) view.clear();
      cut = jumps;
      n.turning = jumps ? Infinity : 0;
      n.from.copy(camera.quaternion);
    }
    n.reset = false;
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
      const t = Math.min(1, n.turning / TURNS_OVER), part = t * t * (3 - 2 * t);
      n.rotation.copy(camera.quaternion);
      camera.quaternion.slerpQuaternions(n.from, n.rotation, part);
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
  const gave = useRef(Infinity);
  const heldLast = useRef(false);
  useFrame(({ camera }, dt) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const n = now.current, paused = useGameStore.getState().paused;
    if (paused) return;
    if (inCharge()) { heldLast.current = true; return; }
    if (heldLast.current) {
      heldLast.current = false;
      gave.current = n.last.distanceTo(camera.position) > 3 ? Infinity : 0;
      if (gave.current) { parts.lens.set(USUAL_LENS); cutPicture(); }
    }
    if (gave.current < TURNS_OVER && !looksBack()) {
      gave.current += dt;
      const t = Math.min(1, gave.current / TURNS_OVER);
      n.rotation.copy(camera.quaternion);
      camera.quaternion.slerpQuaternions(n.seen, n.rotation, t * t * (3 - 2 * t));
    }
    const fov = parts.lens.to(USUAL_LENS, 5, dt);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = Math.abs(fov - USUAL_LENS) < 0.02 ? USUAL_LENS : fov;
      camera.updateProjectionMatrix();
    }
  }, -0.85);

  return null;
}
