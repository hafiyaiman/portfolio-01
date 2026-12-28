"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Quaternion, Vector3 } from "three";
import { drivingFrame } from "../environment/route";
import { CARS, type Car } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { borrowSky, returnSky, useDaylightStep } from "../graphics/Lighting";
import { useQuality } from "../graphics/useGraphicsStore";
import { listener } from "../multiplayer/connection";
import { fogDensity } from "../multiplayer/friendLights";
import { localCar } from "../multiplayer/localCar";
import { ghosted } from "../multiplayer/remoteView";
import { HUNTER, HunterBody, hunterPose } from "./hunterBody";
import { hunt, useHuntStore } from "./huntControl";
import { HUNT } from "./hunter";
import { Mirror } from "./mirror";

const own = new Vector3(), ownTurn = new Quaternion(), behind = new Vector3();

/** Metres from the middle of its mass to the rear end of its collision block. The bumper reaches 0.09 to 0.27 m farther, which mirror.ts makes up for. */
const rearOf = ({ floor, middle }: Car) => floor.half[2] - middle;

/** The Yellow Car, and the mirror to see it in. */
export function YellowCar() {
  const [{ scene: model }] = useGLTF(HUNTER.files.low), get = useThree(state => state.get), step = useDaylightStep();
  const car = useMemo(() => new HunterBody(model), [model]), mirror = useMemo(() => new Mirror(), []);
  const ghost = useRef(false), { effects } = useQuality();

  useEffect(() => () => car.dispose(), [car]);
  useEffect(() => () => mirror.dispose(), [mirror]);
  useEffect(() => {
    const sky = borrowSky(get().gl, step);
    car.setEnvironment(sky.target.texture);
    return () => returnSky(sky);
  }, [car, get, step]);
  // The time to read waits for this.
  useEffect(() => {
    hunt.mounted = true;
    return () => { hunt.mounted = false; };
  }, []);

  // After the camera (-2 to -0.9), the air (-0.5) and the street lamps (-0.4).
  useFrame(({ camera, gl, scene, size }, dt) => {
    const { hunter, phantom } = hunt, seen = hunter?.shown ? hunter : phantom, { view } = useHuntStore.getState(), density = fogDensity(scene);
    listener.position.copy(camera.position);
    listener.rotation.copy(camera.quaternion);
    own.fromArray(localCar.state.position);
    ownTurn.fromArray(localCar.state.rotation);
    if (seen) car.put(seen);
    else car.hide();
    // One that only the mirror shows.
    const unreal = phantom !== null && seen === phantom && phantom.seen === "mirror";

    const looking = view === "ready" || view === "running";
    mirror.show(looking);
    const at = localCar.state.routeDistance ?? 0, chased = seen && seen.phase !== "pass" && seen.at < at && (seen.way > 0 ? at - seen.at < 60 || seen.phase === "eyes" : seen.phase === "watch");
    // The road behind, or whoever follows on it.
    if (looking) behind.copy(chased ? hunterPose.position : drivingFrame(Math.max(0, Math.min(HUNT.to, at) - 30), 1).point).y += 0.6;
    if (unreal) mirror.snap();
    if (looking) mirror.draw(gl, scene, size, own, ownTurn, rearOf(CARS[useGarageStore.getState().build.car]), behind, dt, effects === "low" ? 1 / 15 : 1 / 24, eye => {
      car.show(true);
      car.setGhost(false);
      car.shine(seen, eye, density);
    });
    car.show(!unreal);
    // While the player reads it is see-through, so that those shaders are ready too.
    ghost.current = seen ? ghosted(ghost.current, hunterPose.position, own, ownTurn, camera.position) : view === "ready";
    car.setGhost(ghost.current);
    car.shine(unreal ? null : seen, camera, density);
  }, -0.3);

  return <>
    <primitive object={car.group} dispose={null} />
    <primitive object={car.lights.glare} dispose={null} />
    <primitive object={car.lights.pool} dispose={null} />
    <primitive object={mirror.quad} dispose={null} />
  </>;
}
