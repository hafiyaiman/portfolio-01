"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { DoubleSide, type Group, MeshStandardMaterial, TextureLoader } from "three";
import { lightByLamps } from "../graphics/nightLights";
import { weatherLit } from "../graphics/weathering";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { MOST_MEMORIALS, useMemorials } from "./breakControl";
import { boardTexture, flowerGeometry, flowerTexture, stoneGeometry, woodGeometry, writeBoard } from "./memorialModel";

/** Metres at which one can be made out. */
const SEEN = 160;
/** Darker than it is painted, or headlights bleach it until nobody can read it. */
const WOOD = "#a39c93", PETALS = "#c4c4c4";

/** Where the car went over. All places are there from the start and out of sight, so nothing has to be built after a crash. */
export function Memorials() {
  const ground = useLoader(TextureLoader, GROUND_TEXTURE), all = useMemorials(state => state.all), groups = useRef<(Group | null)[]>([]);
  const parts = useMemo(() => {
    const flowers = flowerTexture(), petals = new MeshStandardMaterial({ map: flowers, color: PETALS, alphaTest: 0.5, side: DoubleSide, roughness: 0.8 });
    lightByLamps(petals);
    const boards = Array.from({ length: MOST_MEMORIALS }, () => {
      const map = boardTexture(), material = new MeshStandardMaterial({ map, color: WOOD, roughness: 0.92 });
      lightByLamps(material);
      return { map, material };
    });
    return { flowers, petals, boards, wood: woodGeometry(), stones: stoneGeometry(), bunches: flowerGeometry(), stone: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), ground, "paint") };
  }, [ground]);
  useEffect(() => () => {
    const { boards, ...others } = parts;
    for (const part of Object.values(others)) part.dispose();
    for (const { map, material } of boards) { map.dispose(); material.dispose(); }
  }, [parts]);
  const written = useRef<number[]>([]);
  useEffect(() => { written.current = []; }, [parts]);
  useEffect(() => {
    for (const memorial of all) if (written.current[memorial.slot] !== memorial.id) {
      written.current[memorial.slot] = memorial.id;
      writeBoard(parts.boards[memorial.slot].map, memorial);
    }
  }, [all, parts]);
  useFrame(({ camera }) => groups.current.forEach((group, slot) => {
    if (!group) return;
    const one = useMemorials.getState().all.find(memorial => memorial.slot === slot);
    group.visible = !!one && Math.hypot(camera.position.x - one.x, camera.position.y - one.y, camera.position.z - one.z) < SEEN;
    if (one) { group.position.set(one.x, one.y, one.z); group.rotation.y = one.yaw; }
  }));
  return parts.boards.map(({ material }, slot) => <group key={slot} ref={group => { groups.current[slot] = group; }} visible={false}>
    <mesh geometry={parts.wood} material={material} castShadow receiveShadow />
    <mesh geometry={parts.stones} material={parts.stone} castShadow receiveShadow />
    <mesh geometry={parts.bunches} material={parts.petals} castShadow receiveShadow />
  </group>);
}
