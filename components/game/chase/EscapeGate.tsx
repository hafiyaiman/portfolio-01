"use client";

import { useMemo } from "react";
import { drivingFrame } from "../environment/route";
import { CHASE_FINISH } from "./chaseMessages";
import { useChaseStore } from "./useChaseStore";

export function EscapeGate() {
  const visible = useChaseStore(({ view }) => view?.mode !== "wanted" && (view?.phase === "countdown" || view?.phase === "running"));
  const gate = useMemo(() => drivingFrame(CHASE_FINISH, 1), []);
  if (!visible) return null;
  return <group position={gate.point} rotation={[0, Math.atan2(gate.tangent.x, gate.tangent.z), 0]} name="Pursuit escape zone">
    {[-3, 3].map(side => <mesh key={side} position={[side, 1.68, 0]}>
      <boxGeometry args={[0.13, 3.4, 0.16]} /><meshStandardMaterial color="#37e0ad" emissive="#128d68" emissiveIntensity={1.8} />
    </mesh>)}
    <mesh position={[0, 3.36, 0]}>
      <boxGeometry args={[6.15, 0.13, 0.16]} /><meshStandardMaterial color="#37e0ad" emissive="#128d68" emissiveIntensity={1.8} />
    </mesh>
  </group>;
}
