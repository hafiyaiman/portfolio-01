"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, MeshStandardMaterial, SRGBColorSpace, Vector3 } from "three";
import { climbFrame } from "../environment/climb";
import { ROAD_WIDTH, roadSurfaceHeightAt } from "../environment/track";
import { FINISH_METRES } from "../multiplayer/raceMessages";
import { seesFinish, useRaceStore } from "./useRaceStore";

const SEEN = 420;
/** Two rows of squares, half a metre before the line. */
const SQUARE = 0.75, ROWS = 2, ABOVE = 0.03;
const POSTS = ROAD_WIDTH / 2 + 0.95, POST = 0.12;
const LOW = 5.6, HIGH = 6.8;
const NIGHT = "#0b2530", PAPER = "#fff1dc", SUN = "#ff4b2b";

const { point, right, tangent } = climbFrame(FINISH_METRES - 0.01);
const along = tangent.clone().setY(0).normalize();
const at = (across: number, ahead: number, y?: number) => {
  const place = point.clone().addScaledVector(right, across).addScaledVector(along, ahead);
  return place.setY(y === undefined ? roadSurfaceHeightAt(place.x, place.z) + ABOVE : point.y + y);
};

/** The squares on the road and the two posts, in one mesh. */
function lineGeometry() {
  const positions: number[] = [], colors: number[] = [];
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: Color) => {
    for (const corner of [a, b, c, a, c, d]) { positions.push(...corner.toArray()); colors.push(color.r, color.g, color.b); }
  };
  const dark = new Color(NIGHT), light = new Color("#ecebe6"), post = new Color(SUN), columns = ROAD_WIDTH / SQUARE;
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < columns; column++) {
    const x = column * SQUARE - ROAD_WIDTH / 2, z = (row - ROWS) * SQUARE;
    quad(at(x, z), at(x, z + SQUARE), at(x + SQUARE, z + SQUARE), at(x + SQUARE, z), (row + column) % 2 ? dark : light);
  }
  for (const side of [-POSTS, POSTS]) {
    const corners = [[-POST, -POST], [POST, -POST], [POST, POST], [-POST, POST]];
    corners.forEach(([x, z], i) => {
      const [nextX, nextZ] = corners[(i + 1) % 4];
      quad(at(side + x, z, -1), at(side + nextX, nextZ, -1), at(side + nextX, nextZ, HIGH), at(side + x, z, HIGH), post);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function bannerGeometry() {
  // Seen from below the line, the left of the driver is on the side of `right`.
  const corners = [at(POSTS, 0, LOW), at(-POSTS, 0, LOW), at(-POSTS, 0, HIGH), at(POSTS, 0, HIGH)];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners.flatMap(corner => corner.toArray()), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

function bannerTexture() {
  const canvas = document.createElement("canvas"), draw = canvas.getContext("2d")!;
  canvas.width = 1024; canvas.height = 88;
  draw.fillStyle = NIGHT;
  draw.fillRect(0, 0, 1024, 88);
  for (const left of [0, 936]) for (let i = 0; i < 16; i++) {
    draw.fillStyle = (i + (i >> 2)) % 2 ? NIGHT : PAPER;
    draw.fillRect(left + (i % 4) * 22, (i >> 2) * 22, 22, 22);
  }
  draw.fillStyle = PAPER;
  draw.font = "900 64px Impact, 'Arial Black', sans-serif";
  draw.textAlign = "center";
  draw.textBaseline = "middle";
  draw.letterSpacing = "14px";
  draw.fillText("FINISH", 519, 47);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Marks where a race ends, for those in it. Nothing collides with it. */
export function FinishLine() {
  const group = useRef<Group>(null);
  const parts = useMemo(() => {
    const texture = bannerTexture();
    return {
      line: lineGeometry(), banner: bannerGeometry(), texture,
      paint: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: 2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      cloth: new MeshStandardMaterial({ map: texture, roughness: 0.9, side: 2 }),
    };
  }, []);
  useEffect(() => () => Object.values(parts).forEach(part => part.dispose()), [parts]);
  useFrame(({ camera }) => { group.current!.visible = seesFinish(useRaceStore.getState()) && camera.position.distanceTo(point) < SEEN; });
  return <group ref={group} name="Finish line">
    <mesh geometry={parts.line} material={parts.paint} receiveShadow />
    <mesh geometry={parts.banner} material={parts.cloth} />
  </group>;
}
