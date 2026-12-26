import { BufferAttribute, BufferGeometry } from "three";

export const RAILS = "Mat_Galvanized steel", ROADSIDE = "Mat_Roadside", TOLL_PLAZA = "Mat_Toll";

/** How the shared ground material paints each part. */
export const GROUND_KINDS: Record<string, number> = { Terrain_0: 0, Terrain_1: 0, Mat_Verge: 1, Pavement: 2, Flat: 3 };

/** One draw: the parts of a cell it holds, and whether the car reflects it. */
export type MeshPlan = { name: string; material: string; reflected: boolean; parts: string[] };

const materialName = (name: string) => name.startsWith("Terrain_") ? "Terrain" : name.replace(/^Mat_/, "");

/** The draws of a cell at a detail. Far away the whole ground is one draw. Close by, terrain and pavement stay
 * separate, because the car reflects only those. */
export function planMeshes(names: readonly string[], detail: 0 | 1): MeshPlan[] {
  const joined = (detail ? ["Terrain_1", "Mat_Verge", "Pavement", "Flat"] : ["Mat_Verge", "Flat"]).filter(name => names.includes(name));
  const group = joined.length > 1 ? joined : [];
  const plans: MeshPlan[] = group.length ? [{ name: detail ? "Far" : "Edge", material: "Ground", reflected: detail === 1, parts: group }] : [];
  for (const name of names) {
    if (group.includes(name) || name === `Terrain_${1 - detail}`) continue;
    // Rails, posts and signs are a few pixels tall where the detailed terrain ends.
    if (detail && (name === RAILS || name === ROADSIDE)) continue;
    plans.push({ name, material: materialName(name), reflected: name === "Pavement" || name.startsWith("Terrain_"), parts: [name] });
  }
  return plans;
}

/** Joins ground parts, in order, for the shared ground material. */
export function mergeGround(parts: readonly { name: string; geometry: BufferGeometry }[]) {
  const total = (count: (geometry: BufferGeometry) => number) => parts.reduce((sum, { geometry }) => sum + count(geometry), 0);
  const vertices = total(g => g.attributes.position.count), corners = total(g => g.index!.count);
  const positions = new Float32Array(vertices * 3), normals = new Int16Array(vertices * 4), colors = new Uint16Array(vertices * 4).fill(65535);
  const kinds = new Uint8Array(vertices), indices = vertices <= 65535 ? new Uint16Array(corners) : new Uint32Array(corners);
  let vertex = 0, corner = 0;
  for (const { name, geometry } of parts) {
    const { position, normal, color } = geometry.attributes, index = geometry.index!;
    positions.set(position.array, vertex * 3);
    for (let i = 0; i < position.count; i++) for (let axis = 0; axis < 3; axis++) normals[(vertex + i) * 4 + axis] = Math.round(normal.array[i * 3 + axis] * 32767);
    // Only the painted parts show their colours; the others keep white.
    if (name === "Flat") colors.set(color.array, vertex * 4);
    kinds.fill(GROUND_KINDS[name], vertex, vertex + position.count);
    for (let i = 0; i < index.count; i++) indices[corner + i] = index.array[i] + vertex;
    vertex += position.count;
    corner += index.count;
  }
  const merged = new BufferGeometry();
  merged.setAttribute("position", new BufferAttribute(positions, 3));
  merged.setAttribute("normal", new BufferAttribute(normals, 4, true));
  merged.setAttribute("color", new BufferAttribute(colors, 4, true));
  merged.setAttribute("groundKind", new BufferAttribute(kinds, 1));
  return merged.setIndex(new BufferAttribute(indices, 1));
}
