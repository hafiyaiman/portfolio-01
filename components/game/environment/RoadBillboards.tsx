"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { BufferGeometry, DataTexture, Float32BufferAttribute, type Group, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, Texture, TextureLoader, Vector3 } from "three";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { signsLit } from "../hunt/gloom";
import { keepSeen } from "../graphics/film";
import { daylight, lightByLamps } from "../graphics/nightLights";
import { useQuality } from "../graphics/useGraphicsStore";
import { weatherLit } from "../graphics/weathering";
import { billboardGeometry, lampGeometry, POSTER_FACE, postersAt } from "./billboardModels";
import { billboardPlaces, BILLBOARDS, pictureWidth, posterHeight } from "./billboards";

/** Metres at which a board shows, at which its pictures load, and at which they are dropped again. */
const SEEN = 600, LOAD = 750, DROP = 1000;
/** How bright the lamps make a picture at night, and the brightness of the screen by day as a share of that at night. */
const LAMPLIT = 0.62, DAY = 0.75;
const pictureOf = (name: string) => `/maps/genting/billboards/${name}.webp?v=1`;

/** Bare vinyl, until a picture has loaded. */
function blankTexture() {
  const blank = new DataTexture(new Uint8Array([150, 150, 145, 255]), 1, 1);
  blank.colorSpace = SRGBColorSpace;
  blank.needsUpdate = true;
  return blank;
}

type Poster = MeshStandardMaterial | MeshBasicMaterial;
function setPicture(material: Poster, picture: Texture) {
  material.map = picture;
  if (material instanceof MeshStandardMaterial) material.emissiveMap = picture;
}
/** Printed vinyl that the sun, the street lamps and at night its own lamps light. */
function vinyl(blank: Texture) {
  const material = new MeshStandardMaterial({ map: blank, emissiveMap: blank, emissive: "#ffffff", emissiveIntensity: 0, roughness: 0.62 });
  lightByLamps(material);
  return material;
}

/** Loads and decodes a picture away from the frame that first shows it. */
async function loadPicture(name: string, sharpness: number) {
  const image = new Image();
  image.src = pictureOf(name);
  await image.decode();
  const picture = new Texture(image);
  picture.colorSpace = SRGBColorSpace;
  picture.anisotropy = sharpness;
  picture.needsUpdate = true;
  return picture;
}

/** A display shines by itself, in just the colours of its picture. */
function screenMaterial(map: Texture | null = null) {
  const material = new MeshBasicMaterial({ map, toneMapped: false });
  material.onBeforeCompile = keepSeen;
  return material;
}

type Pictures = { wanted: boolean; textures: Texture[] };

/** The billboards along the road, with their lamps and pictures. They stand behind the rail, so nothing collides with them. */
export function RoadBillboards() {
  const { shadows } = useQuality(), cast = shadows === "high" || shadows === "ultra";
  const ground = useLoader(TextureLoader, GROUND_TEXTURE), sharpness = useThree(({ gl }) => Math.min(4, gl.capabilities.getMaxAnisotropy()));
  const parts = useMemo(() => {
    const blank = blankTexture(), nothing = () => new Float32BufferAttribute(new Float32Array(9), 3);
    return {
      blank, steel: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }), ground, "steel"), glass: screenMaterial(),
      // One triangle of no size: it has the shader of the pictures built before the first board comes into view.
      first: vinyl(blank), point: new BufferGeometry().setAttribute("position", nothing()).setAttribute("normal", nothing()).setAttribute("uv", new Float32BufferAttribute(new Float32Array(6), 2)),
      boards: BILLBOARDS.map((plan, i) => ({
        plan, place: billboardPlaces[i], at: new Vector3(billboardPlaces[i].x, billboardPlaces[i].y, billboardPlaces[i].z),
        frame: billboardGeometry(plan, billboardPlaces[i]), lamps: lampGeometry(plan), middles: postersAt(plan), wide: pictureWidth(plan),
        materials: plan.posters.map((): Poster => plan.kind === "screen" ? screenMaterial(blank) : vinyl(blank)),
      })),
    };
  }, [ground]);
  const groups = useRef<(Group | null)[]>([]), pictures = useRef<Pictures[]>([]);
  useEffect(() => {
    const held: Pictures[] = parts.boards.map(() => ({ wanted: false, textures: [] }));
    pictures.current = held;
    return () => {
      for (const board of held) { board.wanted = false; board.textures.forEach(texture => texture.dispose()); }
      for (const { frame, lamps, materials } of parts.boards) { frame.dispose(); lamps?.dispose(); materials.forEach(material => material.dispose()); }
      for (const part of [parts.blank, parts.steel, parts.glass, parts.first, parts.point]) part.dispose();
    };
  }, [parts]);

  useFrame(({ camera }) => {
    parts.glass.color.set("#fff1d6").multiplyScalar((0.35 + 0.9 * daylight.night) * signsLit());
    parts.boards.forEach(({ plan, at, materials }, i) => {
      const group = groups.current[i], held = pictures.current[i], away = camera.position.distanceTo(at);
      if (!group || !held) return;
      group.visible = away < SEEN;
      if (away < LOAD && !held.wanted) {
        held.wanted = true;
        plan.posters.forEach((name, k) => void loadPicture(name, sharpness).then(picture => {
          if (!held.wanted || held.textures[k]) return picture.dispose();
          held.textures[k] = picture;
          setPicture(materials[k], picture);
        }, () => { /* The board stays blank. */ }));
      } else if (away > DROP && held.wanted) {
        held.wanted = false;
        materials.forEach(material => setPicture(material, parts.blank));
        held.textures.forEach(texture => texture.dispose());
        held.textures = [];
      }
      if (!group.visible) return;
      for (const material of materials) {
        if (material instanceof MeshStandardMaterial) material.emissiveIntensity = LAMPLIT * daylight.night * signsLit();
        else material.color.setScalar(DAY + (1 - DAY) * daylight.night);
      }
    });
  });

  return <group name="Billboards">
    <mesh geometry={parts.point} material={parts.first} frustumCulled={false} receiveShadow />
    {parts.boards.map(({ plan, place, at, frame, lamps, middles, wide, materials }, i) => (
      <group key={plan.at} ref={group => { groups.current[i] = group; }} position={at} rotation-y={place.turn}>
        <mesh geometry={frame} material={parts.steel} castShadow={cast} receiveShadow />
        {lamps && <mesh geometry={lamps} material={parts.glass} />}
        {middles.map(([x, y], k) => <mesh key={plan.posters[k]} position={[x, y, POSTER_FACE]} material={materials[k]} receiveShadow><planeGeometry args={[wide, posterHeight(wide)]} /></mesh>)}
      </group>
    ))}
  </group>;
}
