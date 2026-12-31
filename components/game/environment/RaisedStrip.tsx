"use client";

import { useEffect, useMemo } from "react";
import { TrimeshCollider } from "@react-three/rapier";
import { type BufferGeometry, MeshStandardMaterial, RepeatWrapping, type Texture } from "three";
import { weatherLit } from "../graphics/weathering";
import { useQuality } from "../graphics/useGraphicsStore";
import { leafTexture, stripFloor, stripHedge, stripWalls } from "./roofStripModels";

/** Corners and faces for physics. */
const shapeOf = ({ attributes: { position } }: BufferGeometry): [Float32Array, Uint32Array] => [position.array as Float32Array, Uint32Array.from({ length: position.count }, (_, i) => i)];

/** The raised strip along the back of the roof car park, with a ramp for cars up to its west end. */
export function RaisedStrip({ ground }: { ground: Texture }) {
  const { shadows } = useQuality(), cast = shadows === "high" || shadows === "ultra";
  const parts = useMemo(() => {
    const leaves = leafTexture(), floor = stripFloor(), walls = stripWalls();
    leaves.wrapS = RepeatWrapping;
    return {
      leaves, floor, walls, hedge: stripHedge(), floorShape: shapeOf(floor), wallShape: shapeOf(walls),
      concrete: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), ground, "paint"),
      green: weatherLit(new MeshStandardMaterial({ map: leaves, roughness: 0.95 }), ground, "sheet"),
    };
  }, [ground]);
  useEffect(() => () => [parts.leaves, parts.floor, parts.walls, parts.hedge, parts.concrete, parts.green].forEach(part => part.dispose()), [parts]);
  return <>
    <TrimeshCollider args={parts.floorShape} friction={0.85} />
    <TrimeshCollider args={parts.wallShape} friction={0.25} />
    <group name="Raised strip of the roof">
      <mesh geometry={parts.floor} material={parts.concrete} receiveShadow />
      <mesh geometry={parts.walls} material={parts.concrete} castShadow={cast} receiveShadow />
      <mesh geometry={parts.hedge} material={parts.green} castShadow={cast} receiveShadow />
    </group>
  </>;
}
