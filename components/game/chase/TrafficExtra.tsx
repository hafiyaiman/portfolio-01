"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { remotes } from "../multiplayer/connection";
import { copyChaseBodyPose } from "./chaseContacts";
import { bezza, motorcycle } from "./chaseCars";

function Wheel({ z }: { z: number }) {
  return <group position={[0, -0.34, z]} rotation={[0, 0, Math.PI / 2]}>
    <mesh><cylinderGeometry args={[0.29, 0.29, 0.12, 12]} /><meshStandardMaterial color="#15191b" /></mesh>
    <mesh><cylinderGeometry args={[0.19, 0.19, 0.128, 10]} /><meshStandardMaterial color="#788791" metalness={0.5} /></mesh>
  </group>;
}

function Bike({ slot }: { slot: number }) {
  return <>
    <Wheel z={-0.63} /><Wheel z={0.68} />
    <mesh position={[0, -0.11, 0.11]}><boxGeometry args={[0.45, 0.33, 0.87]} /><meshStandardMaterial color={slot % 2 ? "#a52022" : "#274765"} /></mesh>
    <mesh position={[0, 0.07, -0.28]}><boxGeometry args={[0.43, 0.12, 0.5]} /><meshStandardMaterial color="#222426" /></mesh>
    <mesh position={[0, 0.13, 0.57]}><boxGeometry args={[0.65, 0.07, 0.09]} /><meshStandardMaterial color="#292c30" /></mesh>
    <mesh position={[0, 0.04, 0.64]}><boxGeometry args={[0.31, 0.15, 0.1]} /><meshStandardMaterial color="#fff1ca" emissive="#bc7924" emissiveIntensity={0.4} /></mesh>
    <mesh position={[0, 0.38, -0.06]} rotation={[0.32, 0, 0]}><capsuleGeometry args={[0.18, 0.34, 3, 8]} /><meshStandardMaterial color="#444f3e" /></mesh>
    <mesh position={[0, 0.71, 0.1]}><sphereGeometry args={[0.15, 10, 8]} /><meshStandardMaterial color="#d6d2c8" /></mesh>
  </>;
}

/** Lightweight original traffic sedan for the Bezza, which has no garage model. */
function Sedan() {
  return <>
    <mesh position={[0, -0.05, 0]}><boxGeometry args={[1.63, 0.51, 4.13]} /><meshStandardMaterial color="#879c9e" metalness={0.35} roughness={0.38} /></mesh>
    <mesh position={[0, 0.38, -0.17]}><boxGeometry args={[1.43, 0.44, 1.99]} /><meshStandardMaterial color="#27393f" metalness={0.5} /></mesh>
    <mesh position={[0, 0.61, -0.17]}><boxGeometry args={[1.43, 0.06, 1.84]} /><meshStandardMaterial color="#879c9e" /></mesh>
    {[-1, 1].flatMap(side => [-1, 1].map(end => <mesh key={side + "," + end} position={[side * 0.75, -0.26, end * 1.26]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.29, 0.29, 0.2, 12]} /><meshStandardMaterial color="#171717" />
    </mesh>))}
    {[-1, 1].map(side => <group key={side} position={[side * 0.59, 0, 0]}>
      <mesh position={[0, 0.08, 2.07]}><boxGeometry args={[0.37, 0.11, 0.035]} /><meshStandardMaterial color="#eee3cf" emissive="#c19f6e" emissiveIntensity={0.4} /></mesh>
      <mesh position={[0, 0.09, -2.07]}><boxGeometry args={[0.37, 0.12, 0.035]} /><meshStandardMaterial color="#a1131b" emissive="#9c0d17" emissiveIntensity={0.35} /></mesh>
    </group>)}
  </>;
}

export function TrafficExtra({ slot }: { slot: number }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    const node = group.current, remote = remotes.get(slot);
    if (!node) return;
    node.visible = !!remote?.drawn;
    if (!remote?.drawn || copyChaseBodyPose(slot, node.position, node.quaternion)) return;
    node.position.copy(remote.pose.position);
    node.quaternion.copy(remote.pose.rotation);
  }, -2.55);
  return <group ref={group} visible={false} name={bezza(slot) ? "Perodua Bezza" : "Motorcycle"}>
    {motorcycle(slot) ? <Bike slot={slot} /> : <Sedan />}
  </group>;
}
