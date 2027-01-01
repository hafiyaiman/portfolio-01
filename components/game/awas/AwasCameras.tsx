"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { type Group, MeshBasicMaterial, MeshStandardMaterial, TextureLoader, Vector3 } from "three";
import { keepSeen } from "../graphics/film";
import { daylight, lightByLamps } from "../graphics/nightLights";
import { weatherLit } from "../graphics/weathering";
import { localCar } from "../multiplayer/localCar";
import { useGarageStore } from "../garage/useGarageStore";
import { carBody } from "../physics/carBody";
import { useGameStore } from "../stores/useGameStore";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { FLASH, flashTexture, HEAD, lensTexture, poleGeometry, SIGN, signFrameGeometry, signTexture } from "./awasModels";
import { hangPicture, mayCatch, writeSaman } from "./awasControl";
import { awasPlaces } from "./awasPlaces";
import { AWAS_CAMERAS, AwasWatch } from "./awasRule";
import { reportSpeed } from "./awasScores";
import { drawSaman } from "./samanImage";
import { takePhoto } from "./samanPhoto";

/** Metres at which they show, and seconds that the flash burns. */
const SEEN = 480, BURNS = 0.16;

/** The AWAS cameras and their signs. They stand behind the rail, so nothing collides with them. A car above the limit is photographed. */
export function AwasCameras() {
  const ground = useLoader(TextureLoader, GROUND_TEXTURE), places = useMemo(() => awasPlaces(), []);
  const parts = useMemo(() => {
    const face = signTexture(), glass = flashTexture(), lens = lensTexture(), board = new MeshStandardMaterial({ map: face, roughness: 0.6 }), eye = new MeshStandardMaterial({ map: lens, roughness: 0.15, metalness: 0.2 });
    lightByLamps(board); lightByLamps(eye);
    const flashes = AWAS_CAMERAS.map(() => { const material = new MeshBasicMaterial({ map: glass, toneMapped: false }); material.onBeforeCompile = keepSeen; return material; });
    return { face, glass, lens, board, eye, flashes, steel: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }), ground, "steel"), pole: poleGeometry(), frame: signFrameGeometry() };
  }, [ground]);
  useEffect(() => () => {
    const { flashes, ...others } = parts;
    for (const part of [...flashes, ...Object.values(others)]) part.dispose();
  }, [parts]);
  const groups = useRef<(Group | null)[]>([]), watch = useRef(new AwasWatch()), burning = useRef(AWAS_CAMERAS.map(() => 0));
  const middles = useMemo(() => places.map(({ pole, sign }) => [new Vector3(pole.x, pole.y, pole.z), new Vector3(sign.x, sign.y, sign.z)]).flat(), [places]);

  // After everything that moves, and before the real picture covers what is drawn on the canvas.
  useFrame(({ gl, scene, camera, size }, dt) => {
    middles.forEach((middle, i) => { const group = groups.current[i]; if (group) group.visible = camera.position.distanceTo(middle) < SEEN; });
    burning.current = burning.current.map((left, i) => {
      parts.flashes[i].color.setScalar(left > 0 ? 1 : 0.42 - 0.3 * daylight.night);
      return Math.max(0, left - dt);
    });
    const { paused, speed, resetId } = useGameStore.getState(), body = carBody.current;
    if (paused || !body) return;
    const caught = watch.current.step(localCar.state.routeDistance, speed, mayCatch(), resetId);
    if (!caught) return;
    const which = AWAS_CAMERAS.indexOf(caught.camera), { pole } = places[which], car = body.translation(), saman = writeSaman(caught, car);
    reportSpeed(saman, useGarageStore.getState().build.car);
    const c = Math.cos(pole.turn), s = Math.sin(pole.turn), lens = HEAD.z + 0.3;
    const from = new Vector3(pole.x + c * HEAD.x + s * lens, pole.y + HEAD.y, pole.z - s * HEAD.x + c * lens);
    // A summons without its picture still counts.
    const failed = () => hangPicture(saman, null);
    try { takePhoto(gl, scene, from, car, size).then(pixels => drawSaman(saman, pixels)).then(blob => hangPicture(saman, blob), failed); } catch { failed(); }
    burning.current[which] = BURNS;
  }, -0.25);

  return <group name="AWAS cameras">
    {places.map(({ pole, sign }, i) => [
      <group key={`pole ${i}`} ref={group => { groups.current[2 * i] = group; }} position={[pole.x, pole.y, pole.z]} rotation-y={pole.turn}>
        <mesh geometry={parts.pole} material={parts.steel} castShadow receiveShadow />
        <mesh position={[HEAD.x, HEAD.y, HEAD.z + 0.062]} material={parts.eye}><circleGeometry args={[0.105, 24]} /></mesh>
        <mesh position={[FLASH.x, FLASH.y, FLASH.z]} material={parts.flashes[i]}><planeGeometry args={[FLASH.wide, FLASH.high]} /></mesh>
      </group>,
      <group key={`sign ${i}`} ref={group => { groups.current[2 * i + 1] = group; }} position={[sign.x, sign.y, sign.z]} rotation-y={sign.turn}>
        <mesh geometry={parts.frame} material={parts.steel} castShadow receiveShadow />
        <mesh position={[0, SIGN.foot + SIGN.high / 2, 0.006]} material={parts.board} receiveShadow><planeGeometry args={[SIGN.wide, SIGN.high]} /></mesh>
      </group>,
    ])}
  </group>;
}
