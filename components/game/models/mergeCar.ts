import { BufferAttribute, BufferGeometry, Group, Matrix3, Matrix4, Mesh, Vector3, type InterleavedBufferAttribute, type Material, type MeshStandardMaterial, type Object3D } from "three";
import { CATALOG, OPTIONAL_PARTS } from "../garage/catalog.ts";
import type { Level } from "../graphics/quality.ts";

export type CarDetail = "full" | "medium" | "low";

export const LAMP_ROLES: ReadonlySet<string> = new Set(["head", "signal", "tail", "brake", "reverse", "beaconLeft", "beaconRight"]);

// Strut brace, turbo, engine, intake, and the fittings around them. Under either
// bonnet only slivers show through panel gaps, yet they are many triangles.
const ENGINE_BAY: ReadonlySet<number> = new Set([38, 205, 229, 286, 2820]);
const BONNETS = CATALOG.bonnet.options.flatMap(option => option.parts);

/** For the player's own car. Friends' cars are "low", and the nearest few "medium". */
export function carDetail(vegetation: Level): CarDetail {
  return vegetation === "high" || vegetation === "ultra" ? "full" : vegetation === "potato" ? "low" : "medium";
}

export function isPartShown(part: number, selected: ReadonlySet<number>): boolean {
  if (OPTIONAL_PARTS.has(part)) return selected.has(part);
  return !(ENGINE_BAY.has(part) && BONNETS.some(id => selected.has(id)));
}

const IDENTITY = new Matrix4();
const isPacked = (attribute: BufferAttribute | InterleavedBufferAttribute) =>
  attribute instanceof BufferAttribute && attribute.array instanceof Float32Array && attribute.itemSize === 3;

type Batch = { material: Material; role?: string; meshes: Mesh[]; vertices: number; indices: number };

/**
 * Merges the meshes shown for a build into one mesh per material and lamp role,
 * in the space of root. Source geometry and materials are shared, not changed.
 */
export function mergeCar(root: Object3D, selected: ReadonlySet<number>): { group: Group; triangles: number; dispose(): void } {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const batches = new Map<string, Batch>();
  root.traverseVisible(node => {
    if (!(node instanceof Mesh) || !isPartShown(node.userData.sourcePart, selected)) return;
    const material = node.material as Material;
    const role = LAMP_ROLES.has(node.userData.role) ? (node.userData.role as string) : undefined;
    const key = `${material.uuid}/${role ?? ""}`;
    let batch = batches.get(key);
    if (!batch) batches.set(key, (batch = { material, role, meshes: [], vertices: 0, indices: 0 }));
    batch.meshes.push(node);
    batch.vertices += node.geometry.attributes.position.count;
    batch.indices += node.geometry.index!.count;
  });

  const group = new Group();
  const matrix = new Matrix4(), normalMatrix = new Matrix3(), vector = new Vector3();
  let triangles = 0;
  for (const { material, role, meshes, vertices, indices } of batches.values()) {
    const positions = new Float32Array(vertices * 3), normals = new Float32Array(vertices * 3);
    // Only a picture needs a place on it.
    const uvs = (material as MeshStandardMaterial).map ? new Float32Array(vertices * 2) : null;
    const plateUvs = meshes.some(({ geometry }) => geometry.attributes.plateUv) ? new Float32Array(vertices * 2) : null;
    const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    let vertex = 0, corner = 0;
    for (const mesh of meshes) {
      const { position, normal, uv, plateUv } = mesh.geometry.attributes, source = mesh.geometry.index!;
      matrix.multiplyMatrices(toRoot, mesh.matrixWorld);
      // The car files store assembled coordinates, so this path keeps a mid-run change short.
      if (matrix.equals(IDENTITY) && isPacked(position) && isPacked(normal)) {
        positions.set(position.array, vertex * 3);
        normals.set(normal.array, vertex * 3);
      } else {
        normalMatrix.getNormalMatrix(matrix);
        for (let i = 0; i < position.count; i++) {
          vector.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(positions, (vertex + i) * 3);
          vector.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix).toArray(normals, (vertex + i) * 3);
        }
      }
      if (plateUvs && plateUv) plateUvs.set(plateUv.array, vertex * 2);
      // Number plates have a place of their own instead.
      if (uvs && uv) for (let i = 0; i < uv.count; i++) uvs.set([uv.getX(i), uv.getY(i)], (vertex + i) * 2);
      for (let i = 0; i < source.count; i++) index[corner + i] = source.array[i] + vertex;
      vertex += position.count;
      corner += source.count;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    if (uvs) geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
    if (plateUvs) geometry.setAttribute("plateUv", new BufferAttribute(plateUvs, 2));
    geometry.setIndex(new BufferAttribute(index, 1));
    const merged = new Mesh(geometry, material);
    merged.name = role ? `${material.name} (${role})` : material.name;
    if (role) merged.userData.role = role;
    group.add(merged);
    triangles += indices / 3;
  }
  return {
    group,
    triangles,
    dispose() {
      for (const mesh of group.children) (mesh as Mesh).geometry.dispose();
    },
  };
}
