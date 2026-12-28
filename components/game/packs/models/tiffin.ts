import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, LatheGeometry, TubeGeometry, Vector2, Vector3 } from "three";
import { join, part, type Area } from "./shapes.ts";

/** Metres. A real one is a third of this. */
export const TIFFIN_HEIGHT = 0.8;
/** On its picture: brushed steel on the left, painted enamel on the rest. */
export const STEEL_AREA: Area = [0.01, 0.23, 0.02, 0.98], ENAMEL_AREA: Area = [0.25, 1, 0, 1];
const SIDES = 22, FOOT = 0.03, TIER = 0.17, TIERS = 3, TOP = FOOT + TIERS * TIER, SIDE = 0.224;
const X = new Vector3(1, 0, 0);

/** Lies back over the edge behind it. */
const lid = (point: Vector3) => point.sub(new Vector3(0, TOP, -0.21)).applyAxisAngle(X, -1.9).add(new Vector3(0, TOP, -0.21));
/** Folds down to the front, out of the way of the lid. */
const handle = (point: Vector3) => point.sub(new Vector3(0, 0.58, 0)).applyAxisAngle(X, 1.7).add(new Vector3(0, 0.58, 0));

/** A mangkuk tingkat: three round tins of steel and enamel in a frame with a handle. It stands on 0, and has a second shape in which it is open. */
export function tiffinGeometry() {
  const round = (points: [r: number, y: number][], up: number, sides = SIDES) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y + up)), sides);
  const steel = { area: STEEL_AREA }, parts = [];
  for (let i = 0; i < TIERS; i++) {
    const up = FOOT + i * TIER;
    parts.push(part(round([[0.172, 0], [0.198, 0.014]], up), steel), part(round([[0.198, 0.014], [0.201, 0.142]], up), { area: ENAMEL_AREA }), part(round([[0.201, 0.142], [0.212, 0.148], [0.212, 0.162], [0.202, 0.169]], up), steel));
  }
  // The inside of the highest tin, seen once the lid is up.
  parts.push(part(round([[0.202, -0.001], [0.192, -0.11], [0.001, -0.115]], TOP), steel));
  parts.push(part(round([[0.215, -0.012], [0.217, 0.012], [0.196, 0.026], [0.11, 0.05], [0.001, 0.056]], TOP), { ...steel, moved: lid }));
  parts.push(part(round([[0.014, 0.05], [0.028, 0.072], [0.02, 0.086], [0.001, 0.09]], TOP, 8), { color: "#d9b46a", ...steel, moved: lid }));
  const bar = (wide: number, high: number, deep: number, x: number, y: number) => new BoxGeometry(wide, high, deep).translate(x, y, 0);
  parts.push(part(bar(2 * SIDE + 0.012, 0.014, 0.05, 0, 0.007), steel), part(round([[0.19, 0.012], [0.19, 0.03]], 0), steel));
  for (const s of [-1, 1]) {
    parts.push(part(bar(0.012, 0.59, 0.04, s * SIDE, 0.297), steel));
    // The clasp that holds the lid down, and its pin.
    parts.push(part(bar(0.03, 0.05, 0.055, s * (SIDE + 0.004), TOP + 0.01), { color: "#c9ccca", ...steel }), part(new CylinderGeometry(0.014, 0.014, 0.03, 6).rotateZ(Math.PI / 2).translate(s * (SIDE + 0.012), 0.58, 0), { color: "#d9b46a", ...steel }));
  }
  const arch = new CatmullRomCurve3([[-SIDE, 0.58], [-SIDE * 0.97, 0.66], [-0.13, 0.765], [0, 0.785], [0.13, 0.765], [SIDE * 0.97, 0.66], [SIDE, 0.58]].map(([x, y]) => new Vector3(x, y, 0)));
  parts.push(part(new TubeGeometry(arch, 14, 0.011, 5), { ...steel, moved: handle }));
  parts.push(part(new CylinderGeometry(0.02, 0.02, 0.17, 8).rotateZ(Math.PI / 2).translate(0, 0.782, 0), { color: "#6b3f22", ...steel, moved: handle }));
  return join(parts);
}
