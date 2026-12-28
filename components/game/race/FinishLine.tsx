"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { weatherLit } from "../graphics/weathering";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { CanvasTexture, Group, MeshStandardMaterial, SRGBColorSpace, TextureLoader } from "three";
import { bannerGeometry, lineGeometry, lineOf, NIGHT } from "./finishShape";
import { useHuntStore } from "../hunt/huntControl";
import { seesFinish, useRaceStore } from "./useRaceStore";

const SEEN = 420;
const PAPER = "#fff1dc";

function bannerTexture(words: string) {
  const canvas = document.createElement("canvas"), draw = canvas.getContext("2d")!;
  canvas.width = 1024; canvas.height = 88;
  draw.fillStyle = NIGHT;
  draw.fillRect(0, 0, 1024, 88);
  for (const left of [0, 936]) for (let i = 0; i < 16; i++) {
    draw.fillStyle = (i + (i >> 2)) % 2 ? NIGHT : PAPER;
    draw.fillRect(left + (i % 4) * 22, (i >> 2) * 22, 22, 22);
  }
  draw.fillStyle = PAPER;
  draw.font = `900 ${words.length > 6 ? 56 : 64}px Impact, 'Arial Black', sans-serif`;
  draw.textAlign = "center";
  draw.textBaseline = "middle";
  draw.letterSpacing = "14px";
  draw.fillText(words, 519, 47);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Marks where a race ends, for those in it. Nothing collides with it. */
export function FinishLine() {
  const group = useRef<Group>(null), route = useRaceStore(({ race }) => race?.route ?? "full"), hunted = useHuntStore(({ view }) => view !== "off");
  const ground = useLoader(TextureLoader, GROUND_TEXTURE);
  const parts = useMemo(() => {
    const line = lineOf(hunted ? "full" : route), texture = bannerTexture(!hunted && route === "loop" ? "START AND FINISH" : "FINISH");
    return {
      point: line.point,
      line: lineGeometry(line), banner: bannerGeometry(line), texture,
      paint: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: 2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ground, "paint"),
      cloth: new MeshStandardMaterial({ map: texture, roughness: 0.9, side: 2 }),
    };
  }, [route, hunted, ground]);
  useEffect(() => () => [parts.line, parts.banner, parts.texture, parts.paint, parts.cloth].forEach(part => part.dispose()), [parts]);
  useFrame(({ camera }) => { group.current!.visible = (hunted || seesFinish(useRaceStore.getState())) && camera.position.distanceTo(parts.point) < SEEN; });
  return <group ref={group} name="Finish line">
    <mesh geometry={parts.line} material={parts.paint} receiveShadow />
    <mesh geometry={parts.banner} material={parts.cloth} />
  </group>;
}
