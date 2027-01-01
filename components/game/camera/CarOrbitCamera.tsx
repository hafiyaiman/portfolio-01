"use client";

import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { breakaway } from "../breakaway/breakControl";
import { OrbitControls } from "@react-three/drei";
import { Group, Quaternion, Vector3 } from "three";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { carBody } from "../physics/carBody";
import { CalmView } from "./calmView";
import { liftOverRoad } from "./roadClearance";
import { mayLook, swingBack } from "./lookAround";
import { keepInTunnel } from "./tunnelView";
import { charge, driftInCharge, onboardInCharge } from "./cameraCharge";
import { useCameraStore } from "./useCameraStore";
import { isHunting } from "../hunt/huntControl";
import { notifyCameraReset, useGameStore } from "../stores/useGameStore";
import { actionForCode, useKeyBindings } from "../stores/useKeyBindings";
import { drivingInput } from "../physics/useDrivingInput";

type OrbitControlsRef = ComponentRef<typeof OrbitControls>;

/** Metres before the car at which the camera behind it looks. */
const AHEAD = 1.6;
/** Metres that it stands above the car. */
const HEIGHT = 3.4;
/** The same for the camera close behind it, its distance as a share of the usual one, and how much higher it looks. */
const NEARER = { height: 2.1, share: 0.72, up: 0.45 };
/** In a hunt it stands lower and looks up by this much more, or the mirror would cover the road ahead. */
const HUNTED = { lower: 0.7, up: 0.7 };

/** Metres that the camera stays above the hillside while it follows a falling car. */
const OVER_GROUND = 1.6;
/** The leaves between the camera and a fallen car are not drawn: the picture begins this far before the car. */
const CLEAR = 3, NEAR = 0.1;
/** Where a car has come to rest in the forest it moves in to this share of its distance, under the leaves. */
const CLOSE = 0.55;

export function CarOrbitCamera({ car }: { car: RefObject<Group | null> }) {
  const { world, rapier } = useRapier();
  const controls = useRef<OrbitControlsRef>(null);
  const reset = useRef(true);
  const lookingBack = useRef(false);
  /** A drift style held the camera in the last frame. */
  const away = useRef(false);
  /** So did one that is fixed to the car. */
  const aboard = useRef(false);
  /** The distance chosen in the free view, while a tunnel wall holds the camera nearer. */
  const zoom = useRef(0);
  /** The camera behind the car turns with a drag while the car stands, and swings back once it drives. */
  const view = useRef<"behind" | "around" | "returning">("behind");
  const ahead = useRef(AHEAD);
  /** 0 is the usual place, 1 the lower one of a hunt. */
  const low = useRef(0);
  /** How much higher than usual it looks. */
  const up = useRef(0);
  const mode = useCameraStore((state) => state.mode);
  const still = useReducedMotion(), [calm] = useState(() => new CalmView());
  const scratch = useRef({
    position: new Vector3(),
    delta: new Vector3(),
    forward: new Vector3(),
    desired: new Vector3(),
    look: new Vector3(),
    rotation: new Quaternion(),
    previousCameraPosition: new Vector3(),
    previousCameraRotation: new Quaternion(),
  });

  useEffect(() => {
    const recenter = () => {
      reset.current = true;
    };
    const key = (event: KeyboardEvent) => {
      if (useGameStore.getState().paused) return;
      if (
        event.target instanceof HTMLElement &&
        /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)
      )
        return;
      const action = actionForCode(useKeyBindings.getState().bindings, event.code);
      if (action === "recenterCamera" && !event.repeat) notifyCameraReset();
      if (action === "toggleCamera" && !event.repeat)
        useCameraStore.getState().step(1);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("genting-reset-camera", recenter);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("genting-reset-camera", recenter);
    };
  }, []);

  useFrame(({ camera }, dt) => {
    const orbit = controls.current;
    const model = car.current;
    if (!orbit || !model) return;
    const s = scratch.current;
    model.getWorldPosition(s.position);
    s.position.y += 0.2;
    model.getWorldQuaternion(s.rotation);
    s.forward.set(0, 0, 1).applyQuaternion(s.rotation);
    s.forward.y = 0;
    s.forward.normalize();
    if (reset.current && !carBody.spins) calm.clear();
    if (still) {
      const heading = calm.step(Math.atan2(s.forward.x, s.forward.z), carBody.spins, dt);
      s.forward.set(Math.sin(heading), 0, Math.cos(heading));
    }
    // A tumbling car would whirl the view round, so in a fall it keeps looking the way the car went.
    const falling = breakaway.current, fall = falling?.gap.thrown;
    if (fall) s.forward.set(fall.x, 0, fall.z).normalize();
    const { speed, paused, routeDistance } = useGameStore.getState();
    if (!paused && (drivingInput.lookBack || drivingInput.lookBackButton)) {
      if (!lookingBack.current) {
        s.previousCameraPosition.copy(camera.position);
        s.previousCameraRotation.copy(camera.quaternion);
        lookingBack.current = true;
      }
      orbit.enabled = false;
      camera.position.copy(s.position).addScaledVector(s.forward, 8.5);
      camera.position.y += HEIGHT;
      liftOverRoad(camera.position, routeDistance);
      keepInTunnel(camera.position, s.position);
      camera.lookAt(s.look.copy(s.position).addScaledVector(s.forward, -AHEAD));
      return;
    }
    if (lookingBack.current) {
      camera.position.copy(s.previousCameraPosition);
      camera.quaternion.copy(s.previousCameraRotation);
      lookingBack.current = false;
    }
    const hunting = isHunting(), onboard = onboardInCharge({ mode, hunting, falling: !!falling, spins: carBody.spins });
    if (onboard || driftInCharge({ mode, hunting, falling: !!falling, spins: carBody.spins, noRoom: charge.noRoom })) {
      // Another camera moves it. What this one needs to take over again is kept up to date.
      orbit.enabled = false;
      orbit.target.copy(s.position);
      view.current = "behind";
      reset.current = false;
      away.current = true;
      aboard.current = onboard;
      return;
    }
    if (away.current) {
      away.current = false;
      // From a place far beside the road it would fly through the hill, and from the bonnet through the car.
      if (aboard.current || camera.position.distanceTo(s.position) > 15) reset.current = true;
    }
    const around = view.current === "around";
    const looks = mode !== "free" && !paused && mayLook(speed, around);
    orbit.enabled = mode === "free" || looks;
    if (mode === "free") view.current = "behind";
    else if (around && !looks && !paused) {
      // What is left of the drag must not turn the view the next time.
      orbit.enableDamping = false;
      orbit.update();
      orbit.enableDamping = true;
      view.current = "returning";
    }
    ahead.current += ((view.current === "around" ? 0 : AHEAD) - ahead.current) * (1 - Math.exp(-6 * Math.min(dt, 0.1)));
    const hunted = hunting ? 1 : 0;
    low.current = reset.current ? hunted : low.current + (hunted - low.current) * (1 - Math.exp(-3 * Math.min(dt, 0.1)));
    const close = mode === "close" && !hunting && !falling;
    const height = close ? NEARER.height : HEIGHT - HUNTED.lower * low.current, distance = close ? NEARER.share : 1;
    if (reset.current) {
      // Clear any pending drag inertia before returning to the rear view.
      orbit.enableDamping = false;
      orbit.reset();
      camera.position.copy(s.position).addScaledVector(s.forward, -8.5 * distance);
      camera.position.y += height;
      liftOverRoad(camera.position, routeDistance);
      keepInTunnel(camera.position, s.position);
      orbit.target.copy(s.position);
      orbit.update();
      orbit.enableDamping = true;
      reset.current = false;
      zoom.current = 0;
      view.current = "behind";
      ahead.current = AHEAD;
    } else if (mode !== "free" && view.current !== "around") {
      zoom.current = 0;
      s.delta.subVectors(s.position, orbit.target);
      camera.position.add(s.delta);
      const near = falling && falling.seconds > 1.5 ? CLOSE + (1 - CLOSE) * Math.min(1, speed / 60) : 1;
      s.desired
        .copy(s.position)
        .addScaledVector(s.forward, -(8.5 + Math.min(speed / 70, 2)) * near * distance);
      s.desired.y += height * near;
      liftOverRoad(s.desired, routeDistance);
      if (fall) {
        const from = s.position.y + 60, { x, z } = s.desired;
        const under = world.castRay(new rapier.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 120, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC);
        if (under) s.desired.y = Math.max(s.desired.y, from - under.timeOfImpact + OVER_GROUND);
      }
      keepInTunnel(s.desired, s.position);
      if (view.current === "returning") {
        s.delta.subVectors(camera.position, s.position);
        if (swingBack(s.delta, s.desired.sub(s.position), dt)) view.current = "behind";
        camera.position.copy(s.position).add(s.delta);
        liftOverRoad(camera.position, routeDistance);
        keepInTunnel(camera.position, s.position);
      } else camera.position.lerp(s.desired, 1 - Math.exp(-4 * Math.min(dt, 0.1)));
      orbit.target.copy(s.position);
      s.look.copy(s.position).addScaledVector(s.forward, ahead.current);
      up.current = HUNTED.up * low.current + (close ? NEARER.up : 0);
      s.look.y += up.current * ahead.current / AHEAD;
      camera.lookAt(s.look);
    } else {
      // Translate both ends equally: follow the car without overwriting the orbit.
      s.delta.subVectors(camera.position, orbit.target);
      if (zoom.current) s.delta.setLength(zoom.current);
      camera.position.copy(s.position).add(s.delta);
      orbit.target.copy(s.position);
    }
    // Trees hold nothing back, so the camera may stand inside one.
    const near = falling && falling.seconds > 1.5 ? Math.max(NEAR, camera.position.distanceTo(s.position) - CLEAR) : NEAR;
    if ("near" in camera && Math.abs(camera.near - near) > 0.01) {
      camera.near += (near - camera.near) * (falling ? 1 - Math.exp(-3 * Math.min(dt, 0.1)) : 1);
      camera.updateProjectionMatrix();
    }
  }, -2); // Update the follow target before Drei's OrbitControls tick at -1.

  // After that tick, because it pushes the camera out to `minDistance`, which may lie behind a wall.
  useFrame(({ camera }) => {
    const orbit = controls.current;
    if (!orbit || !orbit.enabled) return;
    const chosen = camera.position.distanceTo(orbit.target);
    keepInTunnel(camera.position, orbit.target);
    zoom.current = camera.position.distanceTo(orbit.target) < chosen - 0.01 ? chosen : 0;
    if (mode === "free") return;
    // The tick looks straight at the car. The camera behind it looks a little ahead.
    const { look, forward } = scratch.current;
    look.copy(orbit.target).addScaledVector(forward, ahead.current).y += up.current * ahead.current / AHEAD;
    camera.lookAt(look);
  }, -0.9);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={mode === "free"}
      onStart={() => { if (mode !== "free") view.current = "around"; }}
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.65}
      zoomSpeed={0.8}
      minDistance={4}
      maxDistance={18}
      minPolarAngle={0.15}
      maxPolarAngle={1.35}
    />
  );
}
