import { BufferGeometry, CatmullRomCurve3, CylinderGeometry, Float32BufferAttribute, Quaternion, TubeGeometry, Vector3 } from "three";
import type { CarId } from "../../garage/catalog.ts";
import { join, part } from "./shapes.ts";
import { STEEL_AREA } from "./tiffin.ts";

export const UMBRELLA_WIDE = 2.4;
/** Height of each roof above the ground, measured on the models at the place where the umbrella stands. */
export const ROOFS: Record<CarId, number> = { s15: 1.286, s70: 1.438, saga: 1.489, x50: 1.593, axia: 1.513, myvi: 1.478, civic: 1.429, satria: 1.391 };
/** Metres behind the middle of the mass, where every car has its roof. */
export const ROOF_BEHIND = 0.5;

const REACH = UMBRELLA_WIDE / 2, PANELS = 8, TOP = 0.92, FALL = 0.36, WIDE = (2 * Math.PI) / PANELS;
const drop = (share: number) => TOP - FALL * (0.35 * share + 0.65 * share * share);
const rib = (i: number, share: number, under = 0) => {
  const angle = (i + 0.5) * WIDE, away = REACH * share;
  return new Vector3(Math.sin(angle) * away, drop(share) - under, Math.cos(angle) * away);
};
/** Folded, everything lies down along the pole. */
const folded = (point: Vector3) => {
  const away = Math.hypot(point.x, point.z), near = away < 1e-6 ? 0 : (0.02 + 0.05 * away / REACH) / away;
  return point.set(point.x * near, TOP - 0.72 * away / REACH, point.z * near);
};

/** The cloth between two ribs hangs a little, and its edge is cut in a curve. */
function panel(i: number) {
  const ROWS = 7, COLUMNS = 6, positions: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let row = 0; row <= ROWS; row++) for (let column = 0; column <= COLUMNS; column++) {
    const share = row / ROWS, t = (column / COLUMNS) * 2 - 1, slack = (1 - t * t) * share;
    const point = rib(i, share).lerp(rib(i + 1, share), (t + 1) / 2);
    point.multiply(new Vector3(1 - 0.05 * slack * share, 1, 1 - 0.05 * slack * share)).y -= 0.03 * slack;
    positions.push(...point.toArray());
    uv.push(0.5 + 0.5 * t * share, share);
  }
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
    const a = row * (COLUMNS + 1) + column, b = a + COLUMNS + 1;
    if (row) indices.push(a, b, a + 1);
    indices.push(a + 1, b, b + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3)).setAttribute("uv", new Float32BufferAttribute(uv, 2)).setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function rod(from: Vector3, to: Vector3, thick: number, sides = 5) {
  const line = to.clone().sub(from);
  return new CylinderGeometry(thick, thick, line.length(), sides, 1).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), line.clone().normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}

/** A payung on a foot that holds on to the roof, which is at 0. Two groups: the cloth, and what holds it. Its second shape is folded. */
export function umbrellaGeometry() {
  const cloth = Array.from({ length: PANELS }, (_, i) => part(panel(i), { moved: folded }));
  const steel = { area: STEEL_AREA }, brass = { color: "#d9b46a", ...steel }, frame = [];
  for (let i = 0; i < PANELS; i++) {
    const curve = new CatmullRomCurve3([0.02, 0.35, 0.7, 1.01].map(share => rib(i, share, 0.012)));
    frame.push(part(new TubeGeometry(curve, 5, 0.007, 4), { ...steel, moved: folded }));
    frame.push(part(rod(new Vector3(0, 0.56, 0), rib(i, 0.5, 0.016), 0.006, 4), { ...steel, moved: folded }));
  }
  frame.push(part(rod(new Vector3(0, 0.02, 0), new Vector3(0, TOP + 0.02, 0), 0.017, 8), { color: "#7a4a28", ...steel }));
  frame.push(part(rod(new Vector3(0, 0.52, 0), new Vector3(0, 0.6, 0), 0.032, 10), brass), part(rod(new Vector3(0, TOP - 0.01, 0), new Vector3(0, TOP + 0.05, 0), 0.034, 10), brass), part(rod(new Vector3(0, TOP + 0.05, 0), new Vector3(0, TOP + 0.13, 0), 0.012, 6), brass));
  frame.push(part(new CylinderGeometry(0.03, 0.1, 0.05, 14).translate(0, 0.025, 0), { color: "#2b2c2d", ...steel }));
  return join([join(cloth), join(frame)], true);
}
