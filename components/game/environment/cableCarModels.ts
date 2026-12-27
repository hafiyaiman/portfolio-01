import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GAUGE } from "./cableCar.ts";

const STEEL = "#c3c7c4", DARK = "#25282a", CONCRETE = "#8d8b84", GLASS = "#4b6673", PALE = "#dfe1dd", WHITE = "#e6e6e0", FLOOR = "#77766f";
/** Everything a cabin or tower is made of has one colour per part, so one material draws it all. */
function paint(geometry: BufferGeometry, color: string) {
  const { r, g, b } = new Color(color), { count } = geometry.attributes.position;
  geometry.deleteAttribute("uv");
  return geometry.setAttribute("color", new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
}
/** A box from its lowest corner to its highest. */
export const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string) =>
  paint(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color);
/** A tube between two places, `a` metres thick at one end and `b` at the other. */
export function tube(from: Vector3, to: Vector3, a: number, b: number, color: string, sides = 12) {
  const line = to.clone().sub(from), turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), line.clone().normalize());
  return paint(new CylinderGeometry(b, a, line.length(), sides, 1).applyMatrix4(new Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new Vector3(1, 1, 1))), color);
}
export function join(parts: BufferGeometry[]) {
  const whole = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return whole;
}

/** Towers higher than this divide into two arms, as the tall ones above the road do. */
const FORKED = 34;

/** A tower of pale steel tubes, its foot at 0 and the ropes at `height`. The line runs along z. */
export function towerGeometry(height: number) {
  const at = (x: number, y: number) => new Vector3(x, y, 0), side = GAUGE / 2, head = height - 0.75;
  const parts = [box(-1.7, -3, -1.7, 1.7, 0.45, 1.7, CONCRETE)];
  if (height > FORKED) {
    const fork = height * 0.62;
    parts.push(tube(at(0, 0), at(0, fork), 1.15, 0.85, STEEL, 16));
    for (const s of [-1, 1]) parts.push(tube(at(s * 0.15, fork - 0.8), at(s * side, head), 0.62, 0.42, STEEL));
  } else parts.push(tube(at(0, 0), at(0, head), 0.55 + height / 70, 0.48, STEEL, 16));
  parts.push(box(-side - 1.1, head - 0.3, -0.3, side + 1.1, head + 0.15, 0.3, DARK));
  // The post of the thin line between the ropes.
  parts.push(box(-0.07, head, -0.07, 0.07, height + 1.3, 0.07, DARK));
  for (const s of [-1, 1]) {
    // The rope runs over a row of wheels, with a walkway beside it.
    parts.push(box(s * side - 0.12, height - 0.5, -2.9, s * side + 0.12, height - 0.22, 2.9, DARK));
    for (let z = -2.6; z < 2.7; z += 1.04) parts.push(paint(new CylinderGeometry(0.2, 0.2, 0.16, 8).rotateZ(Math.PI / 2).translate(s * side, height - 0.2, z), DARK));
    const out = s * (side + 0.75);
    parts.push(box(out - 0.35, height - 0.95, -2.9, out + 0.35, height - 0.88, 2.9, STEEL));
    parts.push(box(out + s * 0.35 - 0.03, height + 0.1, -2.9, out + s * 0.35 + 0.03, height + 0.16, 2.9, STEEL));
    for (const z of [-2.8, 0, 2.8]) parts.push(box(out + s * 0.35 - 0.03, height - 0.9, z - 0.03, out + s * 0.35 + 0.03, height + 0.1, z + 0.03, STEEL));
  }
  return join(parts);
}

/** A cabin for ten, hung from its grip at 0. It travels along z. */
export function cabinGeometry() {
  // Outline of the body at each height: metres below the rope, half its width and half its length.
  const rings: [y: number, x: number, z: number, color: string][] = [
    [-5.1, 0.72, 0.85, PALE], [-4.95, 0.95, 1.1, PALE], [-4.3, 1.04, 1.24, PALE], [-4.3, 1.045, 1.245, GLASS],
    [-3.35, 1.0, 1.18, GLASS], [-2.98, 0.86, 1.02, GLASS], [-2.98, 0.88, 1.04, DARK], [-2.84, 0.6, 0.75, DARK],
  ];
  const AROUND = 16, positions: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const [y, x, z, color] of rings) {
    const { r, g, b } = new Color(color);
    for (let i = 0; i < AROUND; i++) {
      // Between a circle and a rectangle.
      const a = (i + 0.5) / AROUND * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), round = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
      positions.push(round(c) * x, y, round(s) * z); colors.push(r, g, b);
    }
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < AROUND; i++) {
    const a = k * AROUND + i, b = k * AROUND + (i + 1) % AROUND;
    indices.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
  }
  const last = (rings.length - 1) * AROUND;
  for (let i = 1; i + 1 < AROUND; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i);
  const body = new BufferGeometry();
  body.setAttribute("position", new Float32BufferAttribute(positions, 3)).setAttribute("color", new Float32BufferAttribute(colors, 3)).setIndex(indices);
  body.computeVertexNormals();
  return join([
    body,
    // Grip, hanger and the frame that carries the cabin; doors and the rack for bags.
    box(-0.14, -0.22, -0.4, 0.14, 0.12, 0.4, DARK), box(-0.06, -2.5, -0.09, 0.06, -0.1, 0.09, STEEL),
    box(-0.5, -2.56, -0.06, 0.5, -2.46, 0.06, STEEL), box(-0.5, -2.95, -0.06, -0.4, -2.5, 0.06, STEEL), box(0.4, -2.95, -0.06, 0.5, -2.5, 0.06, STEEL),
    box(-1.07, -4.9, -0.03, 1.07, -3.2, 0.03, DARK), box(-1.12, -4.6, -0.5, 1.12, -4.5, 0.5, DARK),
  ]);
}

/** Metres that a station reaches along the line on both sides of its middle, and across it. */
export const STATION = { half: 13, across: 7, floor: 5.6, roof: 3.2 };

/** An open hall round the ropes, which run along z at `height` over the ground. `open`: the ends through which cabins come, -1 below and 1 above. */
export function stationGeometry(height: number, open: readonly number[], stripe: string) {
  const { half, across } = STATION, floor = height - STATION.floor, roof = height + STATION.roof, parts: BufferGeometry[] = [];
  parts.push(box(-across, floor - 0.9, -half, across, floor, half, FLOOR), box(-across - 0.05, floor - 0.95, -half - 0.05, across + 0.05, floor - 0.35, half + 0.05, WHITE));
  parts.push(box(-across - 0.06, floor - 0.62, -half - 0.06, across + 0.06, floor - 0.42, half + 0.06, stripe));
  // The roof falls to both sides in steps, each a little higher and narrower.
  [[0, 1, 0.45], [0.45, 0.86, 0.4], [0.85, 0.6, 0.35]].forEach(([up, wide, high], i) => parts.push(box(-across * wide - 0.5, roof + up, -half - 0.8 + i * 0.5, across * wide + 0.5, roof + up + high, half + 0.8 - i * 0.5, i ? "#9aa1a0" : WHITE)));
  for (const s of [-1, 1]) {
    const wall = (y0: number, y1: number, color: string, thick: number) => parts.push(s > 0 ? box(across - thick, y0, -half, across, y1, half, color) : box(-across, y0, -half, -across + thick, y1, half, color));
    wall(floor, floor + 1.3, WHITE, 0.3); wall(floor + 1.3, roof - 1.4, GLASS, 0.2); wall(roof - 1.4, roof, WHITE, 0.3);
    for (let z = -half; z <= half + 0.01; z += half / 3) parts.push(box(s * across - 0.2, floor, z - 0.15, s * across + 0.2, roof, z + 0.15, WHITE));
    if (!open.includes(s)) parts.push(box(-across, floor, s * half - 0.15, across, roof, s * half + 0.15, WHITE));
  }
  // The wheel each rope turns round, or passes.
  parts.push(paint(new CylinderGeometry(GAUGE / 2 - 0.05, GAUGE / 2 - 0.05, 0.25, 24).translate(0, height, 0), DARK), box(-0.5, height + 0.1, -0.5, 0.5, roof, 0.5, STEEL));
  if (floor > 1.5) for (const x of [-across + 1.2, across - 1.2]) for (const z of [-half + 1.5, 0, half - 1.5]) parts.push(tube(new Vector3(x, -3, z), new Vector3(x, floor - 0.9, z), 0.5, 0.5, WHITE));
  return join(parts);
}
