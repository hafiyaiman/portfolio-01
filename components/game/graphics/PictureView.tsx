"use client";

import { useEffect, useLayoutEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Quaternion, Vector3 } from "three";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { hunt } from "../hunt/huntControl";
import { localCar } from "../multiplayer/localCar";
import { lightsOf } from "../multiplayer/protocol";
import { carBody } from "../physics/carBody";
import { setBeamPattern } from "./airFog";
import { daylight } from "./nightLights";
import { drawPicture, dropPicture, pictureNow, setPicture } from "./picture";
import { useQuality } from "./useGraphicsStore";

const place = new Vector3(), turn = new Quaternion(), ONE = new Vector3(1, 1, 1), at = new Vector3();
/** Half the distance between the headlights, how strong a beam looks in fog, and the rear lights: aside, up, back, and their strength when lit and when braking. */
const LAMPS = { aside: 0.62, low: 1.1, high: 2.6, tail: { aside: 0.62, up: 0.32, back: -2.15, lit: 0.05, braking: 0.16 } };

/** Tells the picture where the player's car and its lamps are. */
function followCar() {
  const body = carBody.current;
  if (!body) { for (const lamp of [...pictureNow.beamAt, ...pictureNow.tails]) lamp.w = 0; return; }
  const { beam, spec } = carOf(useGarageStore.getState().build), lights = lightsOf(localCar.state), dark = 0.15 + 0.85 * Math.max(daylight.night, 0.35 * daylight.cover, 0.4 * daylight.dusk);
  place.copy(body.translation());
  turn.copy(body.rotation());
  pictureNow.carInside.compose(place, turn, ONE).invert();
  pictureNow.beamUp.set(0, 1, 0).applyQuaternion(turn);
  const strength = lights === "off" ? 0 : (lights === "high" ? LAMPS.high : LAMPS.low) * dark * hunt.lamp;
  setBeamPattern(lights === "high" ? 2 : lights === "low" ? 1 : 0);
  const { tail } = LAMPS, red = localCar.state.braking ? tail.braking : lights === "off" ? 0 : tail.lit;
  [-1, 1].forEach((side, i) => {
    at.set(side * LAMPS.aside, beam.y - spec.cgHeight, beam.z).applyQuaternion(turn).add(place);
    pictureNow.beamAt[i].set(at.x, at.y, at.z, strength);
    pictureNow.beamWay[i].set(side * 0.03, lights === "high" ? 0.005 : -0.012, 1).normalize().applyQuaternion(turn);
    at.set(side * tail.aside, tail.up, tail.back + carBody.middle).applyQuaternion(turn).add(place);
    pictureNow.tails[i].set(at.x, at.y, at.z, red * (0.3 + 0.7 * daylight.night));
  });
}

/** Draws every frame of the drive instead of React Three Fiber, the way the quality wants it. While `waiting`, the Curtain draws. */
export function Picture({ waiting }: { waiting: boolean }) {
  const gl = useThree(state => state.gl), invalidate = useThree(state => state.invalidate), quality = useQuality();
  // Before the effects that ask for the first shaders, because those for the screen differ.
  useLayoutEffect(() => {
    setPicture(gl, quality);
    invalidate();
  }, [gl, quality, invalidate]);
  useEffect(() => () => dropPicture(), []);
  // After everything that moves, before the picture.
  useFrame(followCar, -0.2);
  return waiting ? null : <Draw />;
}

function Draw() {
  // A frame with a priority above zero draws instead of React Three Fiber.
  useFrame(({ gl, scene, camera }, seconds) => drawPicture(gl, scene, camera, seconds), 1);
  return null;
}
