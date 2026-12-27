"use client";

import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Object3D, SpotLight } from "three";
import { daylight } from "../graphics/nightLights";
import { localCar } from "../multiplayer/localCar";
import { lightsOf } from "../multiplayer/protocol";
import { useGameStore } from "../stores/useGameStore";
import { beamOf } from "./headlights";

const AIM = 20;

/** Emissive lenses retain the individual lamps; two beams light the road.
 * Small marker lights used to add nine extra lights to every scenery shader. */
export function VehicleLights({ height, front }: { height: number; front: number }) {
  const [targets] = useState(() => [new Object3D(), new Object3D()]);
  const beams = useRef<(SpotLight | null)[]>([]);
  useFrame(() => {
    const reversing = useGameStore.getState().gear === -1, now = beamOf(lightsOf(localCar.state), daylight.night);
    beams.current.forEach((beam, i) => {
      if (!beam) return;
      const side = i ? 1 : -1;
      beam.position.z = reversing ? -2.2 : front;
      beam.intensity = reversing ? 45 : now.intensity;
      beam.distance = reversing ? 48 : now.distance;
      beam.angle = reversing ? 0.46 : now.angle;
      beam.penumbra = reversing ? 0.7 : now.penumbra;
      if (reversing) targets[i].position.set(side * 0.5, -1.063, -12);
      else targets[i].position.set(side * (0.5 + AIM * Math.tan(now.out)), -AIM * Math.tan(now.down), front + AIM);
    });
  });
  return <group position={[0, height, 0]}>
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
