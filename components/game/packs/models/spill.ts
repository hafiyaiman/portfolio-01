import { LatheGeometry, PlaneGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector2, Vector3 } from "three";
import { PACK } from "../packRules.ts";
import { join, part, type Area } from "./shapes.ts";

/** Its splashes reach a little farther than what a car slides on. */
export const SPILL_WIDE = PACK.spillWide + 0.6;
/** On the picture of the glass: ribbed glass, glass with tea in it, and the foam that clings to it. */
export const CLEAR_AREA: Area = [0.01, 0.99, 0.52, 0.98], TEA_AREA: Area = [0.01, 0.99, 0.02, 0.48];

/** Lies on the road, facing up. Its picture says where there is tea. */
export const spillGeometry = () => new PlaneGeometry(SPILL_WIDE, SPILL_WIDE).rotateX(-Math.PI / 2);

/** A kopitiam glass on its side, with its handle, and the last of the tea in it. As everything of the packs, it is larger than a real one. */
export function glassGeometry() {
  const HIGH = 0.52, WIDE = 0.19, SIDES = 24;
  const round = (points: [number, number][]) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), SIDES);
  const handle = new CatmullRomCurve3([[0.16, 0.42], [0.27, 0.4], [0.3, 0.27], [0.25, 0.15], [0.14, 0.13]].map(([x, y]) => new Vector3(x, y, 0)));
  const parts = [
    part(round([[0.001, 0.035], [0.12, 0.03], [0.135, 0], [0.15, 0.03], [0.165, 0.2], [WIDE, HIGH - 0.01], [WIDE - 0.008, HIGH], [WIDE - 0.018, HIGH - 0.01], [0.147, 0.2], [0.13, 0.05], [0.001, 0.045]]), { area: CLEAR_AREA }),
    part(new TubeGeometry(handle, 12, 0.021, 7), { area: CLEAR_AREA }),
    // Tea that has not run out lies along the lower side.
    part(new SphereGeometry(0.13, 14, 8).scale(0.55, 1.45, 0.9).translate(-0.075, 0.22, 0), { area: TEA_AREA }),
  ];
  const glass = join(parts);
  // Over on its side, with the handle up, so that it rests on its rim and its foot.
  glass.rotateZ(Math.PI / 2).computeBoundingBox();
  delete glass.morphAttributes.position;
  const { min, max } = glass.boundingBox!;
  return glass.translate(-(min.x + max.x) / 2, -min.y, 0);
}
