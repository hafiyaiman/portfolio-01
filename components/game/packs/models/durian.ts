import { CatmullRomCurve3, ConeGeometry, Quaternion, SphereGeometry, TubeGeometry, Vector3, type BufferGeometry } from "three";
import { join, part, type Area } from "./shapes.ts";

/** Metres, without its stem. A real one is a third of this. */
export const DURIAN_LONG = 0.9;
/** On its picture: the husk between the spikes, a spike from its foot to its tip, and the bark of the stem. */
export const HUSK_AREA: Area = [0.01, 0.49, 0.01, 0.99], SPIKE_AREA: Area = [0.52, 0.8, 0.01, 0.99], STEM_AREA: Area = [0.83, 0.99, 0.01, 0.99];
/** Half its length and its thickness without spikes, how far a spike stands out, and how many there are. */
const HALF = 0.375, THICK = 0.272, SPIKE = 0.085, SPIKES = 290;
/** Half its size with the spikes, which is how high its middle is over the road. */
export const DURIAN_HIGH = THICK + SPIKE * 0.85;

/** The husk swells over the five chambers inside. */
const swell = (point: Vector3) => {
  const round = 1 + 0.045 * Math.cos(5 * Math.atan2(point.z, point.y)) * Math.max(0, 1 - (point.x / HALF) ** 2);
  return point.set(point.x, point.y * round, point.z * round);
};

/** A durian that lies across the road, so that it rolls about x. */
export function durianGeometry() {
  const husk = new SphereGeometry(1, 24, 16).rotateZ(Math.PI / 2).scale(HALF, THICK, THICK), { position } = husk.attributes, point = new Vector3(), out = new Vector3(), UP = new Vector3(0, 1, 0), stand = new Quaternion();
  for (let i = 0; i < position.count; i++) { swell(point.fromBufferAttribute(position, i)); position.setXYZ(i, point.x, point.y, point.z); }
  husk.computeVertexNormals();
  const parts: BufferGeometry[] = [part(husk, { area: HUSK_AREA })];
  for (let i = 0; i < SPIKES; i++) {
    // Evenly all over, and none of them quite like the next.
    const x = 1 - 2 * (i + 0.5) / SPIKES, r = Math.sqrt(1 - x * x), a = i * 2.39996, odd = Math.sin(i * 12.9898) * 0.5 + 0.5;
    swell(point.set(x * HALF, Math.cos(a) * r * THICK, Math.sin(a) * r * THICK));
    out.set(point.x / HALF ** 2, point.y / THICK ** 2, point.z / THICK ** 2).normalize();
    const high = SPIKE * (0.88 + 0.12 * odd), spike = new ConeGeometry(0.036 + 0.006 * odd, high + 0.012, 5, 1, true).translate(0, high / 2 - 0.006, 0);
    parts.push(part(spike.rotateY(odd * 6).applyQuaternion(stand.setFromUnitVectors(UP, out)).translate(point.x, point.y, point.z), { area: SPIKE_AREA, color: ["#ffffff", "#e9e2c4", "#cfd6b0", "#f2dcb4"][i % 4] }));
  }
  const stem = new CatmullRomCurve3([[HALF - 0.02, 0, 0], [HALF + 0.07, 0.008, 0], [HALF + 0.14, 0.03, 0.012]].map(([x, y, z]) => new Vector3(x, y, z)));
  parts.push(part(new TubeGeometry(stem, 6, 0.03, 8), { area: STEM_AREA }), part(new SphereGeometry(0.041, 10, 6).scale(0.55, 1, 1).translate(HALF + 0.14, 0.03, 0.012), { area: STEM_AREA, color: "#d9c39a" }));
  const durian = join(parts);
  delete durian.morphAttributes.position;
  return durian;
}
