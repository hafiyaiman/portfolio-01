"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { PerspectiveCamera, Quaternion, Vector3, type Group } from "three";
import { breakaway } from "../breakaway/breakControl";
import { useGarageStore } from "../garage/useGarageStore";
import { cutPicture } from "../graphics/picture";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { CockpitModel } from "../cockpit/CockpitModel";
import { seat, useCockpitStore } from "../cockpit/useCockpitStore";
import { isHunting } from "../hunt/huntControl";
import { carBody } from "../physics/carBody";
import { drivingInput } from "../physics/useDrivingInput";
import { useGameStore } from "../stores/useGameStore";
import { onboardInCharge } from "./cameraCharge";
import { isOnboard, modeIn, type CameraMode } from "./cameraModes";
import { onboardLens, onboardSpot, onboardTilt } from "./onboardShots";
import { useCameraStore } from "./useCameraStore";

/** The lens of the follow camera, as in GameCanvas, and how near its picture begins. */
const USUAL_LENS = 58, NEAR = 0.1;
/** Metres that it keeps from a wall before it. The nose reaches a little farther than the block that hits things. */
const FROM_WALL = 0.15, MOST_BACK = 0.5;
const UP = new Vector3(0, 1, 0);

/** The cameras that are fixed to the car. CarOrbitCamera steps aside while one of them is in charge. */
export function OnboardCamera({ car }: { car: RefObject<Group | null> }) {
  const { world, rapier } = useRapier();
  const still = useReducedMotion(), chosen = useCameraStore(state => state.mode);
  const held = useRef<CameraMode | null>(null), lens = useRef(USUAL_LENS), back = useRef(0);
  const scratch = useRef({ rotation: new Quaternion(), origin: new Vector3(), forward: new Vector3(), up: new Vector3(), left: new Vector3(), at: new Vector3() });

  useFrame(({ camera }, dt) => {
    const model = car.current;
    seat.taken = false;
    if (!model || !(camera instanceof PerspectiveCamera)) return;
    const show = (fov: number) => {
      if (Math.abs(camera.fov - fov) < 0.01 && camera.near === NEAR) return;
      camera.fov = fov;
      camera.near = NEAR;
      camera.updateProjectionMatrix();
    };
    const { car: id } = useGarageStore.getState().build, { state, inside } = useCockpitStore.getState();
    const own = modeIn(id, chosen), mode = own === "cockpit" && state !== "ready" ? "bonnet" : own;
    const sit = (yes: boolean) => { if (inside !== yes) useCockpitStore.setState({ inside: yes }); };
    if (!isOnboard(mode) || !onboardInCharge({ mode, hunting: isHunting(), falling: !!breakaway.current, spins: carBody.spins })) {
      sit(false);
      if (held.current) { held.current = null; show(USUAL_LENS); cutPicture(); }
      return;
    }
    sit(mode === "cockpit");
    // CarOrbitCamera looks back for all cameras.
    if (!useGameStore.getState().paused && (drivingInput.lookBack || drivingInput.lookBackButton)) return;
    const { rotation, origin, forward, up, left, at } = scratch.current;
    model.getWorldQuaternion(rotation);
    model.getWorldPosition(origin);
    forward.set(0, 0, 1).applyQuaternion(rotation);
    up.set(0, 1, 0).applyQuaternion(rotation);
    seat.taken = mode === "cockpit";
    const cut = held.current !== mode;
    let pushed = 0;
    if (mode === "bumper") {
      const [, y, z] = onboardSpot(mode, id);
      at.copy(origin).addScaledVector(up, y - carBody.cgHeight);
      const wall = world.castRay(new rapier.Ray(at, forward), z + FROM_WALL, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC);
      if (wall) pushed = Math.min(MOST_BACK, z + FROM_WALL - wall.timeOfImpact);
    }
    back.current = cut ? pushed : back.current + (pushed - back.current) * (1 - Math.exp(-15 * Math.min(dt, 0.1)));
    const [x, y, z] = onboardSpot(mode, id, back.current);
    camera.position.copy(origin).addScaledVector(left.set(1, 0, 0).applyQuaternion(rotation), x).addScaledVector(up, y - carBody.cgHeight).addScaledVector(forward, z);
    // With reduced motion the horizon stays level.
    camera.up.copy(still ? UP : up);
    camera.lookAt(at.copy(camera.position).add(forward));
    camera.rotateX(-onboardTilt(mode, id));
    camera.up.copy(UP);

    const fov = onboardLens(mode, useGameStore.getState().speed, still);
    lens.current = cut ? fov : lens.current + (fov - lens.current) * (1 - Math.exp(-3 * Math.min(dt, 0.1)));
    show(lens.current);
    held.current = mode;
    if (cut) cutPicture();
  }, -1.96); // After CarOrbitCamera at -2, before DriftCamera, which may take over from it.

  return <CockpitModel car={car} />;
}
