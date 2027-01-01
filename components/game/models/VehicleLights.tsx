"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Matrix4, Object3D, SpotLight, type Group } from "three";
import { daylight, nightUniforms } from "../graphics/nightLights";
import { pictureUniforms } from "../graphics/film";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { hunt } from "../hunt/huntControl";
import { localCar } from "../multiplayer/localCar";
import { lightsOf } from "../multiplayer/protocol";
import { useGameStore } from "../stores/useGameStore";
import { beamOf, reverseGlow, shapedBeam } from "./headlights";

const AIM = 20;
/** Metres from the middle of the car to its reverse lamps. */
const BACK = -2.2;

const back = new Matrix4();
/** Tells the ground where the car is drawn, for its shadow under street lamps. `height` is that of the group above the middle of the car's mass. */
function shadeUnder(group: Group, height: number) {
  const { uShadeFrom, uShadeAt, uShadeBody, uShadeCabin } = nightUniforms, { floor, cabin, middle } = carOf(useGarageStore.getState().build);
  group.updateWorldMatrix(true, false);
  uShadeAt.value.setFromMatrixPosition(group.matrixWorld).setW(1);
  uShadeFrom.value.copy(group.matrixWorld).invert().premultiply(back.makeTranslation(0, 0, -middle));
  // The blocks that hit things are thinner than what one sees: the body goes up to the cabin.
  const [low, high] = [floor.y - floor.half[1], cabin.y - cabin.half[1]];
  uShadeBody.value.set(floor.half[0] + 0.05, (high - low) / 2, floor.half[2] + 0.05, (high + low) / 2 - height);
  uShadeCabin.value.set(...cabin.half, cabin.y - height);
}

/** Emissive lenses retain the individual lamps; two beams light the road.
 * The reverse lamps glow on the road in its shader (graphics/nightLights.ts), so the headlights stay as they are.
 * Small marker lights used to add nine extra lights to every scenery shader. */
export function VehicleLights({ height, front }: { height: number; front: number }) {
  const [targets] = useState(() => [new Object3D(), new Object3D()]);
  const beams = useRef<(SpotLight | null)[]>([]);
  const group = useRef<Group>(null);
  useEffect(() => () => { nightUniforms.uShadeAt.value.w = 0; }, []);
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
    if (group.current && daylight.night > 0) shadeUnder(group.current, height);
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
