"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { BoxGeometry, Color, Float32BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, TextureLoader, Vector3 } from "three";
import { localCar } from "../multiplayer/localCar";
import { remotes, serverClock } from "../multiplayer/connection";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { weatherLit } from "../graphics/weathering";
import { frameStats } from "../graphics/frameStats";
import { climbFrame, climbSurfaceAt } from "./climb";
import { ARMS, opensFor, paidToll, TOLL, TOLL_ARMS, TOLL_LANES } from "./toll";
import { useTollPaid } from "./tollPaid";

const HINGE_HEIGHT = 1.02, RAISED = 1.45;
/** Seconds an arm takes to rise or fall. */
const SWING = 0.45;
const SEEN = 420, NEAR = 130;
const BANDS = 8;

const { point, right, tangent } = climbFrame(TOLL.distance);
const along = tangent.clone().setY(0).normalize();
const hinges = TOLL_ARMS.map(({ hinge }) => {
  const at = point.clone().addScaledVector(right, hinge).addScaledVector(along, ARMS);
  at.y = climbSurfaceAt(TOLL.distance + ARMS, at.x, at.z) + HINGE_HEIGHT;
  return at;
});

/** An arm one metre long from its hinge, in red and white bands. */
function armGeometry() {
  const geometry = new BoxGeometry(1, 0.11, 0.05, BANDS).translate(0.5, 0, 0).toNonIndexed();
  const { position } = geometry.attributes, red = new Color("#b80f16"), white = new Color("#ecebe6"), colors: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const middle = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const color = Math.floor(middle * BANDS) % 2 ? red : white;
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

const x = new Vector3(), y = new Vector3(), z = new Vector3(), matrix = new Matrix4();
function placeArm(mesh: InstancedMesh, i: number, open: number) {
  const { reach, length } = TOLL_ARMS[i], angle = RAISED * open * open * (3 - 2 * open);
  x.copy(right).multiplyScalar(reach * Math.cos(angle)).setY(Math.sin(angle));
  z.copy(along).multiplyScalar(reach);
  y.crossVectors(z, x);
  matrix.makeBasis(x.multiplyScalar(length), y, z).setPosition(hinges[i]);
  mesh.setMatrixAt(i, matrix);
  mesh.instanceMatrix.needsUpdate = true;
}

/** Metres past the arms, and across the road. */
function placeOf([px, , pz]: readonly number[]) {
  const dx = px - point.x, dz = pz - point.z;
  return { ahead: dx * along.x + dz * along.z - ARMS, across: dx * right.x + dz * right.z };
}

/** Marks the lanes that open for a car. */
function openLanes(lanes: boolean[], { ahead, across }: ReturnType<typeof placeOf>, [vx, , vz]: readonly number[]) {
  if (Math.abs(ahead) > NEAR) return;
  const speed = vx * along.x + vz * along.z;
  TOLL_LANES.forEach((lane, i) => { lanes[i] ||= opensFor(lane, ahead, across, speed); });
}

/** The barrier arms of the toll. They only move for show: nothing collides with them. */
export function TollGates() {
  const ground = useLoader(TextureLoader, GROUND_TEXTURE);
  const geometry = useMemo(() => armGeometry(), []), material = useMemo(() => weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), ground, "paint"), [ground]);
  const ref = useRef<InstancedMesh>(null), open = useRef<number[]>(TOLL_ARMS.map(() => 0)), lanes = useRef<boolean[]>([]), passed = useRef(Infinity);
  useEffect(() => {
    TOLL_ARMS.forEach((_, i) => placeArm(ref.current!, i, open.current[i]));
    ref.current!.computeBoundingSphere();
    // Raised arms reach higher than the lowered ones measured here.
    ref.current!.boundingSphere!.radius += 4;
    return () => { geometry.dispose(); material.dispose(); };
  }, [geometry, material]);
  useFrame(({ camera }, dt) => {
    const mesh = ref.current!, away = camera.position.distanceTo(point), own = placeOf(localCar.state.position);
    if (paidToll(passed.current, own.ahead, own.across)) useTollPaid.setState(({ times }) => ({ times: times + 1 }));
    passed.current = own.ahead;
    mesh.visible = away < SEEN;
    if (!mesh.visible) return;
    const wanted = lanes.current;
    TOLL_LANES.forEach((_, i) => { wanted[i] = false; });
    openLanes(wanted, own, localCar.state.velocity);
    const serverNow = serverClock.now(frameStats.now);
    for (const { track } of remotes.values()) if (track.latest && track.onRoad(serverNow)) openLanes(wanted, placeOf(track.latest.position), track.latest.velocity);
    TOLL_ARMS.forEach(({ lane }, i) => {
      const before = open.current[i], now = Math.min(1, Math.max(0, before + (wanted[lane] ? dt : -dt) / SWING));
      if (now === before) return;
      open.current[i] = now;
      placeArm(mesh, i, now);
    });
  });
  return <instancedMesh ref={ref} args={[geometry, material, TOLL_ARMS.length]} name="Toll gates" />;
}
