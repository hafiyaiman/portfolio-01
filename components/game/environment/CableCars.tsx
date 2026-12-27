"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, InstancedMesh, LineBasicMaterial, Matrix4, MeshStandardMaterial, Sphere, TextureLoader, Vector3 } from "three";
import { serverClock } from "../multiplayer/connection";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { weatherLit } from "../graphics/weathering";
import { frameStats } from "../graphics/frameStats";
import { useQuality } from "../graphics/useGraphicsStore";
import { cableLoop, type CableLine } from "./cableCar";
import { cabinGeometry, stationGeometry, towerGeometry } from "./cableCarModels";
import { CABLE_LINES } from "./cableCarLines.mjs";

/** Metres at which a cabin is too small to see. */
const SEEN = 1100;
const STRIPES: Record<string, string> = { "Awana Skyway": "#b3262e", "Genting Skyway": "#8fb63a" };

const lines = (CABLE_LINES as readonly CableLine[]).map(line => ({ ...line, loop: cableLoop(line) }));
const CABINS = lines.reduce((sum, { loop }) => sum + loop.cabins, 0);

/** The two ropes and the thin line between them, in pieces short enough to hang. One geometry per span, so that spans out of sight cost nothing. */
function ropeGeometries({ stops, loop }: (typeof lines)[number]) {
  return loop.spans.map(({ from, length }, i) => {
    const pieces = Math.max(4, Math.ceil(length / 12)), points: number[] = [];
    for (let k = 0; k < pieces; k++) {
      const ends = [k, k + 1].map(n => from + n / pieces * length - (n === pieces ? 1e-6 : 0)).map(along => [loop.ropeAt(along, 0), loop.ropeAt(along, 1)]);
      for (const side of [0, 1]) for (const end of ends) points.push(end[side].x, end[side].y, end[side].z);
      if (!stops[i].station && !stops[i + 1].station) for (const [a, b] of ends) points.push((a.x + b.x) / 2, a.y + 1.2, (a.z + b.z) / 2);
    }
    return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
  });
}

/** Towers and stations, each turned to its line and standing at its foot. */
function structures({ name, stops, loop: { spans } }: (typeof lines)[number]) {
  return stops.map((stop, i) => {
    const a = spans[Math.max(0, i - 1)], b = spans[Math.min(spans.length - 1, i)], height = stop.rope - stop.foot;
    const ends = [...(i ? [-1] : []), ...(i < stops.length - 1 ? [1] : [])];
    return {
      key: `${name} ${i}`, position: [stop.x, stop.foot, stop.z] as const, turn: Math.atan2(a.dx + b.dx, a.dz + b.dz),
      station: stop.station, geometry: stop.station ? stationGeometry(height, ends, STRIPES[name]) : towerGeometry(height),
    };
  });
}

/** Longer than any frame, in milliseconds: the game was paused. */
const PAUSE = 250;
/** One drawn thing of no size for each material. A shader is built when it is first drawn, which would stop the picture
 *  for a moment when the first tower or cabin comes into view. */
const NOTHING = new Matrix4().makeScale(0, 0, 0);

const matrix = new Matrix4(), spot = new Vector3();

/** The two cable cars over the road. They only move for show: nothing collides with them. */
export function CableCars() {
  const { shadows, viewDistance } = useQuality(), cast = shadows === "high" || shadows === "ultra";
  const ground = useLoader(TextureLoader, GROUND_TEXTURE);
  const parts = useMemo(() => ({
    cabin: cabinGeometry(), ropes: lines.flatMap(ropeGeometries), built: lines.flatMap(structures),
    steel: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }), ground, "steel"), glass: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.15 }), ground, "panel"),
    walls: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), ground, "paint"),
    rope: new LineBasicMaterial({ color: "#2b2e30" }),
    point: new BufferGeometry().setAttribute("position", new Float32BufferAttribute(new Float32Array(18), 3)).setAttribute("normal", new Float32BufferAttribute(new Float32Array(18), 3)).setAttribute("color", new Float32BufferAttribute(new Float32Array(18), 3)),
  }), [ground]);
  const ref = useRef<InstancedMesh>(null), alone = useRef({ time: 0, seen: 0 });
  useEffect(() => () => {
    for (const geometry of [parts.cabin, parts.point, ...parts.ropes, ...parts.built.map(b => b.geometry)]) geometry.dispose();
    for (const material of [parts.steel, parts.glass, parts.walls, parts.rope]) material.dispose();
  }, [parts]);
  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh) return;
    // The same clock for everybody in a room, so friends see the same cabins. Alone, it stands still in a pause.
    const own = alone.current, step = frameStats.now - own.seen;
    if (step < PAUSE) own.time += step;
    own.seen = frameStats.now;
    const seconds = (serverClock.ready ? serverClock.now(frameStats.now) : own.time) / 1000, far = Math.min(viewDistance, SEEN);
    let count = 0;
    for (const { loop } of lines) for (let cabin = 0; cabin < loop.cabins; cabin++) {
      const { x, y, z, dx, dz } = loop.cabinAt(cabin, seconds);
      if (camera.position.distanceToSquared(spot.set(x, y, z)) > far * far) continue;
      matrix.set(dz, 0, dx, x, 0, 1, 0, y, -dx, 0, dz, z, 0, 0, 0, 1);
      mesh.setMatrixAt(count++, matrix);
    }
    if (count === 0) mesh.setMatrixAt(count++, NOTHING);
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <group name="CableCars">
    <instancedMesh ref={ref} args={[parts.cabin, parts.glass, CABINS]} count={0} frustumCulled={false} castShadow={cast} boundingSphere={ALL} />
    <mesh geometry={parts.point} material={parts.steel} frustumCulled={false} castShadow={cast} receiveShadow />
    <mesh geometry={parts.point} material={parts.walls} frustumCulled={false} castShadow={cast} receiveShadow />
    <lineSegments geometry={parts.point} material={parts.rope} frustumCulled={false} />
    {parts.built.map(({ key, position, turn, station, geometry }) => <mesh key={key} geometry={geometry} material={station ? parts.walls : parts.steel} position={position} rotation-y={turn} castShadow={cast} receiveShadow />)}
    {parts.ropes.map((geometry, i) => <lineSegments key={i} geometry={geometry} material={parts.rope} />)}
  </group>;
}
const ALL = new Sphere(new Vector3(), Infinity);
