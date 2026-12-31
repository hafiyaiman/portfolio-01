"use client";

import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Object3D, SpotLight, type Group } from "three";
import { daylight, nightUniforms } from "../graphics/nightLights";
import { pictureUniforms } from "../graphics/film";
import { hunt } from "../hunt/huntControl";
import { localCar } from "../multiplayer/localCar";
import { lightsOf } from "../multiplayer/protocol";
import { useGameStore } from "../stores/useGameStore";
import { beamOf, reverseGlow, shapedBeam } from "./headlights";

const AIM = 20;
/** Metres from the middle of the car to its reverse lamps. */
const BACK = -2.2;

/** Emissive lenses retain the individual lamps; two beams light the road.
 * The reverse lamps glow on the road in its shader (graphics/nightLights.ts), so the headlights stay as they are.
 * Small marker lights used to add nine extra lights to every scenery shader. */
export function VehicleLights({ height, front }: { height: number; front: number }) {
  const [targets] = useState(() => [new Object3D(), new Object3D()]);
  const beams = useRef<(SpotLight | null)[]>([]);
  const group = useRef<Group>(null);
  useFrame(() => {
    const now = (pictureUniforms.uAsLight.value ? shapedBeam : beamOf)(lightsOf(localCar.state), daylight.night);
    beams.current.forEach((beam, i) => {
      if (!beam) return;
      const side = i ? 1 : -1, x = side * 0.5;
      beam.position.set(x, 0, front);
      beam.intensity = now.intensity * hunt.lamp;
      beam.distance = now.distance;
      beam.angle = now.angle;
      beam.penumbra = now.penumbra;
      targets[i].position.set(x + side * AIM * Math.tan(now.out), -AIM * Math.tan(now.down), front + AIM);
    });
    const { uReverse: { value: glow }, uReverseWay: { value: way } } = nightUniforms, car = group.current;
    glow.w = 0;
    if (!car || useGameStore.getState().gear !== -1) return;
    car.updateWorldMatrix(true, false);
    way.set(0, 0, BACK).applyMatrix4(car.matrixWorld);
    glow.set(way.x, way.y, way.z, reverseGlow(daylight.night) * hunt.lamp);
    way.set(0, 0, -1).transformDirection(car.matrixWorld);
  });
  return <group ref={group} position={[0, height, 0]}>
    {[-1, 1].map((side, i) => <group key={side}>
      <primitive object={targets[i]} position={[side * 0.5, -1.063, 24]} />
      {/* Layers 0 and 1: the reflection pass must see the same lights, or every
        * lit material switches shader variants between passes. */}
      <spotLight ref={node => { beams.current[i] = node; }} layers-mask={3}
        position={[side * 0.5, 0, front]} target={targets[i]}
        color="#fff3df" intensity={140} distance={48}
        angle={0.46} penumbra={0.7} decay={1.5} />
    </group>)}
  </group>;
}
