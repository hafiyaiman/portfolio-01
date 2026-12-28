import { CatmullRomCurve3, ConeGeometry, Float32BufferAttribute, SphereGeometry, TubeGeometry, Vector3, type BufferGeometry } from "three";
import { join, part, type Area } from "./shapes.ts";

/** Metres from its nose to its rump, as a real long-tailed macaque. */
export const MONKEY_LONG = 0.62;
/** On its picture: brown fur, pale fur of the belly, and bare skin. */
export const FUR_AREA: Area = [0.005, 0.595, 0.01, 0.99], PALE_AREA: Area = [0.61, 0.79, 0.01, 0.99], SKIN_AREA: Area = [0.81, 0.99, 0.01, 0.99];

type P = [x: number, y: number, z: number];
type Look = { color?: string; area?: Area };
const FUR: Look = { area: FUR_AREA }, PALE: Look = { area: PALE_AREA }, SKIN: Look = { area: SKIN_AREA }, DARK: Look = { area: SKIN_AREA, color: "#6d5a50" };

/** A round part. `turn` leans it forward. In its second shape it has `moved` by so much. */
function ball([x, y, z]: P, [wide, high, long]: P, look: Look, { turn = 0, moved = [0, 0, 0] as P, sides = 12 } = {}) {
  return part(new SphereGeometry(1, sides, Math.round(sides * 0.7)).rotateX(Math.PI / 2).scale(wide, high, long).rotateX(turn).translate(x, y, z), { ...look, moved: point => point.add(new Vector3(...moved)) });
}
/** A limb or a tail that grows thinner, through these points, and through others in its second shape. */
function limb(points: P[], others: P[], thick: number, thin: number, look: Look, steps = 8, sides = 7) {
  const tube = (line: P[]) => {
    const curve = new CatmullRomCurve3(line.map(point => new Vector3(...point))), geometry = new TubeGeometry(curve, steps, 1, sides), { position } = geometry.attributes, middle = new Vector3(), point = new Vector3();
    for (let i = 0; i < position.count; i++) {
      const share = Math.floor(i / (sides + 1)) / steps;
      curve.getPointAt(share, middle);
      point.fromBufferAttribute(position, i).sub(middle).multiplyScalar(thick + (thin - thick) * share).add(middle);
      position.setXYZ(i, point.x, point.y, point.z);
    }
    return geometry;
  };
  const geometry = part(tube(points), look), other = tube(others);
  geometry.morphAttributes.position = [new Float32BufferAttribute(new Float32Array(other.attributes.position.array), 3)];
  other.dispose();
  return geometry;
}

/** A long-tailed macaque that runs along +z. In its first shape it reaches out, and in its second it gathers its legs under it. */
export function monkeyGeometry() {
  const parts: BufferGeometry[] = [];
  const HEAD = 0.02;
  // Its back is a bow, highest over the shoulders.
  parts.push(ball([0, 0.335, -0.13], [0.092, 0.1, 0.15], FUR, { turn: 0.12, moved: [0, 0.03, 0.03] }), ball([0, 0.345, 0.05], [0.098, 0.112, 0.155], FUR, { turn: -0.18, moved: [0, -0.005, 0] }));
  parts.push(ball([0, 0.29, -0.02], [0.078, 0.085, 0.2], PALE, { moved: [0, 0.012, 0.01] }), ball([0, 0.415, 0.15], [0.062, 0.075, 0.1], FUR, { turn: -0.75, moved: [0, HEAD - 0.03, 0] }));
  const nods: P = [0, -HEAD, 0.005];
  const head = (at: P, size: P, look: Look, more = {}) => parts.push(ball(at, size, look, { moved: nods, ...more }));
  head([0, 0.475, 0.215], [0.076, 0.08, 0.086], FUR);
  // The pink face with its muzzle, pale cheeks, and a crest that points back.
  head([0, 0.463, 0.268], [0.052, 0.054, 0.038], SKIN);
  head([0, 0.44, 0.3], [0.033, 0.029, 0.038], SKIN, { sides: 10 });
  head([0, 0.451, 0.334], [0.012, 0.008, 0.006], DARK, { sides: 6 });
  head([0, 0.43, 0.329], [0.021, 0.0035, 0.009], DARK, { sides: 6 });
  head([0, 0.5, 0.281], [0.05, 0.013, 0.02], FUR, { sides: 8 });
  for (const s of [-1, 1]) {
    head([s * 0.05, 0.447, 0.246], [0.032, 0.048, 0.034], PALE, { sides: 8 });
    head([s * 0.021, 0.482, 0.299], [0.0115, 0.0105, 0.008], { area: SKIN_AREA, color: "#3a1c08" }, { sides: 8 });
    head([s * 0.021, 0.483, 0.3055], [0.0052, 0.0052, 0.003], { area: SKIN_AREA, color: "#050302" }, { sides: 6 });
    head([s * 0.08, 0.484, 0.208], [0.012, 0.03, 0.022], SKIN, { sides: 8 });
  }
  parts.push(part(new ConeGeometry(0.03, 0.08, 8).rotateX(-0.9).translate(0, 0.565, 0.19), { ...FUR, moved: point => point.add(new Vector3(...nods)) }));
  for (const s of [-1, 1]) {
    // The two of a pair do not touch the ground at quite the same moment.
    const late = s * 0.035;
    parts.push(limb([[s * 0.07, 0.36, 0.1], [s * 0.088, 0.25, 0.17 + late], [s * 0.08, 0.13, 0.25 + late], [s * 0.075, 0.03, 0.33 + late]], [[s * 0.07, 0.35, 0.09], [s * 0.09, 0.23, 0.045 + late], [s * 0.08, 0.13, 0.02 + late], [s * 0.072, 0.03, -0.05 + late]], 0.044, 0.019, FUR));
    parts.push(limb([[s * 0.066, 0.33, -0.17], [s * 0.095, 0.22, -0.19 + late], [s * 0.085, 0.14, -0.31 + late], [s * 0.08, 0.03, -0.39 + late]], [[s * 0.066, 0.36, -0.13], [s * 0.1, 0.24, -0.02 + late], [s * 0.088, 0.12, -0.08 + late], [s * 0.08, 0.03, 0.02 + late]], 0.062, 0.02, FUR));
    parts.push(ball([s * 0.075, 0.016, 0.352 + late], [0.021, 0.015, 0.042], DARK, { sides: 8, moved: [-s * 0.003, 0, -0.38] }), ball([s * 0.08, 0.016, -0.372 + late], [0.023, 0.015, 0.052], DARK, { sides: 8, moved: [0, 0, 0.41] }));
  }
  parts.push(limb([[0, 0.36, -0.24], [0, 0.42, -0.36], [0, 0.45, -0.52], [0, 0.5, -0.68], [0, 0.61, -0.78]], [[0, 0.38, -0.21], [0, 0.48, -0.31], [0, 0.55, -0.45], [0, 0.56, -0.62], [0, 0.6, -0.75]], 0.024, 0.012, { ...FUR, color: "#d8cdbd" }, 14, 7));
  return join(parts);
}
