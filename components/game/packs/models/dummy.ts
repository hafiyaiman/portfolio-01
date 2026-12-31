import { BoxGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, LatheGeometry, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry } from "three";
import { join, part, type Area } from "./shapes.ts";

/** Metres from the road to the top of its hat, half the way between its wheels, and how large a wheel is. */
export const DUMMY_HIGH = 2.2, WHEEL = 0.31;
/** Where its four wheels are: to the side, and to the front. */
export const WHEELS = [[-0.78, 0.72], [0.78, 0.72], [-0.78, -0.72], [0.78, -0.72]] as const;
/** On its picture: boards, whose grain runs up, straw that runs up too, the sack of its head, an old shirt, old trousers, woven leaves of its hat, and the plate of a learner. */
export const BOARD_AREA: Area = [0.005, 0.245, 0.01, 0.99], STRAW_AREA: Area = [0.255, 0.37, 0.01, 0.99], SACK_AREA: Area = [0.38, 0.62, 0.755, 0.99], SHIRT_AREA: Area = [0.63, 0.995, 0.505, 0.995], TROUSERS_AREA: Area = [0.63, 0.995, 0.005, 0.495], HAT_AREA: Area = [0.38, 0.62, 0.255, 0.745], PLATE_AREA: Area = [0.38, 0.62, 0.005, 0.245];

const UP = new Vector3(0, 1, 0), DECK = 0.5;
type P = [x: number, y: number, z: number];
const TINTS = ["#ffffff", "#e6d8c4", "#cdbfa9", "#f1e4cc"];
/** The same tuft at every visit. */
const odd = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** A board from one point to another, along its grain. No two show the same piece of wood. */
function board(from: P, to: P, wide: number, thick: number, i: number) {
  const a = new Vector3(...from), b = new Vector3(...to), line = b.clone().sub(a), [u0, u1, v0, v1] = BOARD_AREA, slot = (u1 - u0) / 5, left = u0 + slot * (i % 5);
  // `wide` lies across the cart as far as that is possible.
  const geometry = new BoxGeometry(wide, line.length(), thick), turn = new Quaternion().setFromUnitVectors(UP, line.normalize());
  return part(geometry.applyQuaternion(turn).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), { area: [left, left + slot * 0.96, v0, v1], color: TINTS[i % TINTS.length] });
}

/** Straws that stick out of a sleeve. */
function tuft(at: P, way: P, many: number, long: number, spread: number, seed: number): BufferGeometry[] {
  const out = new Vector3(...way).normalize(), line = new Vector3(), turn = new Quaternion(), [u0, u1, v0, v1] = STRAW_AREA;
  return Array.from({ length: many }, (_, i) => {
    const n = seed * 97 + i * 5, l = long * (0.6 + 0.4 * odd(n)), u = u0 + (u1 - u0) * 0.85 * odd(n + 1);
    line.set(odd(n + 2) - 0.5, odd(n + 3) - 0.5, odd(n + 4) - 0.5).multiplyScalar(2 * spread).add(out).normalize();
    const straw = new ConeGeometry(0.011, l, 4, 1, true).translate(0, l * 0.42, 0).applyQuaternion(turn.setFromUnitVectors(UP, line));
    return part(straw.translate(at[0] + (odd(n + 5) - 0.5) * 0.09, at[1] + (odd(n + 6) - 0.5) * 0.09, at[2] + (odd(n + 7) - 0.5) * 0.09), { area: [u, u + (u1 - u0) * 0.12, v0, v1], color: TINTS[i % 4] });
  });
}
const sleeve = (points: P[], thick: number, area: Area, color?: string) => part(new TubeGeometry(new CatmullRomCurve3(points.map(point => new Vector3(...point))), 9, thick, 10), { area, color });

/** A man of straw in old clothes, who sits on a box on a small cart of boards and looks along +z. The road is at 0. Its wheels are apart. */
export function dummyGeometry() {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) parts.push(board([(i - 2) * 0.262, DECK - 0.03, -1.15 - 0.03 * odd(i)], [(i - 2) * 0.262, DECK - 0.03, 1.12 + 0.05 * odd(i + 9)], 0.25, 0.05, i));
  for (const z of [-0.72, 0.72]) parts.push(board([-0.72, WHEEL, z], [0.72, WHEEL, z], 0.08, 0.08, 7), ...[-0.5, 0.5].map(x => board([x, WHEEL - 0.03, z], [x, DECK - 0.05, z], 0.14, 0.12, 8)));
  // Low sides, and a higher board at the back.
  for (const x of [-0.655, 0.655]) {
    parts.push(board([x, DECK + 0.11, -1.12], [x, DECK + 0.11, 1.1], 0.04, 0.17, x < 0 ? 1 : 3));
    for (const z of [-1.05, 0, 1.02]) parts.push(board([x * 1.05, DECK - 0.06, z], [x * 1.05, DECK + 0.23, z], 0.05, 0.08, 4));
  }
  for (const y of [0.09, 0.27]) parts.push(board([-0.68, DECK + y, -1.15], [0.68, DECK + y, -1.15], 0.17, 0.04, y > 0.2 ? 6 : 2));
  parts.push(board([-0.66, DECK + 0.07, 1.12], [0.66, DECK + 0.07, 1.12], 0.13, 0.04, 9));
  // The plate of a learner, on the back and a little crooked.
  const plate = new BoxGeometry(0.4, 0.4, 0.015).rotateY(Math.PI).rotateZ(0.06).translate(0.02, DECK + 0.19, -1.185);
  parts.push(part(plate, { area: PLATE_AREA }));
  // The box it sits on.
  for (let i = 0; i < 3; i++) for (const z of [-0.42, 0.1]) parts.push(board([-0.33, DECK + 0.075 + i * 0.145, z], [0.33, DECK + 0.075 + i * 0.145, z], 0.135, 0.03, i + (z > 0 ? 3 : 0)));
  for (let i = 0; i < 3; i++) for (const x of [-0.32, 0.32]) parts.push(board([x, DECK + 0.075 + i * 0.145, -0.42], [x, DECK + 0.075 + i * 0.145, 0.1], 0.03, 0.135, i + 2));
  for (let i = 0; i < 4; i++) parts.push(board([-0.35, DECK + 0.45, -0.37 + i * 0.14], [0.35, DECK + 0.45, -0.37 + i * 0.14], 0.03, 0.13, i));

  const SEAT = DECK + 0.47, SHOULDER = SEAT + 0.6, HEAD = SHOULDER + 0.29;
  // A stick through both sleeves holds its arms out, and another its back.
  parts.push(board([-0.98, SHOULDER - 0.13, -0.16], [0.98, SHOULDER - 0.03, -0.16], 0.045, 0.045, 1), board([0, DECK, -0.24], [0, HEAD, -0.17], 0.05, 0.05, 2));
  const body = ([[0.001, 0], [0.2, 0.01], [0.235, 0.1], [0.225, 0.22], [0.25, 0.38], [0.245, 0.5], [0.17, 0.62], [0.09, 0.68]] as const).map(([r, y]) => new Vector2(r, y));
  parts.push(part(new LatheGeometry(body, 18).scale(1.1, 1, 0.82).translate(0, SEAT, -0.16), { area: SHIRT_AREA }));
  // A rope for a belt.
  parts.push(part(new TorusGeometry(0.232, 0.02, 6, 22).rotateX(Math.PI / 2).scale(1.13, 1, 0.85).translate(0, SEAT + 0.13, -0.16), { area: STRAW_AREA, color: "#b99f6e" }));
  parts.push(sleeve([[0, SEAT + 0.03, -0.14], [-0.1, SEAT + 0.07, 0.0], [0.0, SEAT + 0.05, 0.02]], 0.1, TROUSERS_AREA));
  for (const s of [-1, 1]) {
    const hand = SHOULDER - 0.08 + s * 0.04, shin = s > 0 ? 0.05 : -0.03;
    parts.push(sleeve([[s * 0.12, SHOULDER - 0.06, -0.16], [s * 0.36, SHOULDER - 0.05 + s * 0.02, -0.15], [s * 0.6, hand - 0.03, -0.16], [s * 0.76, hand, -0.16]], 0.088, SHIRT_AREA, s > 0 ? "#f3ece0" : undefined));
    parts.push(...tuft([s * 0.75, hand, -0.16], [s, -0.12, 0.05], 30, 0.27, 0.36, 3 + s));
    parts.push(sleeve([[s * 0.1, SEAT + 0.08, -0.1], [s * 0.16, SEAT + 0.1, 0.16], [s * 0.19, SEAT + 0.03, 0.34], [s * 0.2, SEAT - 0.2, 0.4 + shin], [s * 0.21, SEAT - 0.33, 0.42 + shin]], 0.1, TROUSERS_AREA));
    parts.push(...tuft([s * 0.21, SEAT - 0.32, 0.42 + shin], [0, -1, 0.35], 24, 0.2, 0.4, 7 + s));
  }
  parts.push(...tuft([0, SHOULDER + 0.06, -0.15], [0, 0.25, 0.1], 34, 0.2, 1.1, 11));
  // A cloth round its neck, with the ends behind.
  parts.push(part(new TorusGeometry(0.125, 0.045, 8, 18).rotateX(Math.PI / 2 - 0.15).translate(0, SHOULDER + 0.08, -0.15), { area: SHIRT_AREA, color: "#e0714f" }));
  for (const s of [-1, 1]) parts.push(part(new ConeGeometry(0.07, 0.3, 6).scale(1, 1, 0.3).rotateX(0.35).rotateZ(s * 0.35).translate(s * 0.07, SHOULDER - 0.05, -0.36), { area: SHIRT_AREA, color: "#e0714f" }));
  // The picture of the face begins at the back of its head and ends there.
  const head = new SphereGeometry(0.185, 20, 14), { uv } = head.attributes;
  for (let i = 0; i < uv.count; i++) uv.setX(i, Math.min(1, Math.max(0, uv.getX(i))));
  parts.push(part(head.scale(0.95, 1.12, 0.98).rotateY(-Math.PI / 2).rotateZ(0.09).translate(0, HEAD, -0.13), { area: SACK_AREA }));
  // A terendak, the hat of the rice fields.
  const hat = new LatheGeometry([[0.45, 0], [0.43, 0.012], [0.3, 0.095], [0.16, 0.185], [0.001, 0.262]].map(([r, y]) => new Vector2(r, y)), 28), under = new ConeGeometry(0.44, 0.24, 28, 1, true).scale(-1, 1, 1).translate(0, 0.115, 0);
  for (const [one, color] of [[hat, "#ffffff"], [under, "#8d7650"]] as const) parts.push(part(one.rotateX(-0.1).rotateZ(0.12).translate(0, HEAD + 0.075, -0.14), { area: HAT_AREA, color }));
  // Straw that has fallen on the boards.
  for (let i = 0; i < 7; i++) parts.push(...tuft([(odd(i) - 0.5) * 1.0, DECK + 0.015, i % 2 ? 0.45 + 0.5 * odd(i + 20) : -0.65 - 0.35 * odd(i + 20)], [odd(i + 40) - 0.5, 0.12, odd(i + 60) - 0.5], 6, 0.3, 0.3, 20 + i));
  return only(join(parts));
}

/** One wheel of the cart, round its own middle: boards held together by two bars, in a rim. It rolls about x. */
export function wheelGeometry() {
  const [u0, u1, v0, v1] = BOARD_AREA, half = (u1 - u0) * 0.5, disc = new CylinderGeometry(WHEEL - 0.02, WHEEL - 0.02, 0.07, 22).rotateZ(Math.PI / 2), rim = new TorusGeometry(WHEEL - 0.025, 0.025, 6, 26).scale(1, 1, 2.2).rotateY(Math.PI / 2);
  const parts = [part(disc, { area: [u0, u0 + half, v0, v0 + (v1 - v0) * 0.3] }), part(rim, { area: [u0, u1, v0, v1], color: "#8c7a66" })];
  for (const s of [-1, 1]) {
    for (const z of [-0.11, 0.11]) parts.push(board([s * 0.045, -0.235, z], [s * 0.045, 0.235, z], 0.03, 0.06, z > 0 ? 1 : 3));
    parts.push(part(new CylinderGeometry(0.05, 0.06, 0.08, 10).rotateZ(Math.PI / 2).translate(s * 0.06, 0, 0), { area: [u0, u0 + half, v0, v1], color: "#6e5a45" }));
  }
  return only(join(parts));
}

/** Without a second shape. */
function only(geometry: BufferGeometry) {
  delete geometry.morphAttributes.position;
  return geometry;
}
