import type { useRapier } from "@react-three/rapier";
import { BufferAttribute, BufferGeometry, type Mesh } from "three";
import type { CellData } from "../world/CellStreamer.ts";
import type { Piece } from "./breakControl.ts";
import { alongBarrier, cutOut, DRAWN, feetOf, SOLID, type Point } from "./cut.ts";

type Physics = Pick<ReturnType<typeof useRapier>, "world" | "rapier">;
type Collider = ReturnType<Physics["world"]["createCollider"]>;
type Cell = { data: CellData; meshes: Map<string, Mesh>; colliders: Collider[] };

/** What a divider is drawn with: its rail, its posts and its concrete, alone or joined with the verge. */
const PARTS = ["Mat_Galvanized steel", "Mat_Roadside", "Flat", "Edge"];
const MOST_PIECES = 12, PIECE = 2.5;

/** Opens the divider along a line in all cells that it runs through. Returns what came off, and how to put it back. */
export function openWorld(cells: Iterable<Cell>, line: Point[], { world, rapier }: Physics): { pieces: Piece[]; mend: () => void } {
  const undo: (() => void)[] = [], pieces: Piece[] = [], feet: Point[][] = [], all = [...cells];
  for (const cell of all) {
    cell.data.colliders.forEach(({ name, vertices, indices, friction }, i) => {
      if (name !== "Col_Rail") return;
      const { kept, removed } = cutOut(vertices, indices, line, SOLID);
      feet.push(...feetOf(vertices, removed));
      if (!removed.length || !cell.colliders[i]) return;
      const replace = (corners: ArrayLike<number>) => {
        if (world.getCollider(cell.colliders[i].handle)) world.removeCollider(cell.colliders[i], true);
        // Nothing left is a grain far below the mountain, so that the others keep their places in the list.
        return cell.colliders[i] = world.createCollider(corners.length ? rapier.ColliderDesc.trimesh(vertices, Uint32Array.from(corners)).setFriction(friction)
          : rapier.ColliderDesc.ball(0.01).setTranslation(0, -5000, 0));
      };
      const opened = replace(kept);
      // A cell that was dropped meanwhile comes back whole by itself.
      undo.push(() => { if (cell.colliders[i] === opened) replace(indices); });
    });
  }
  // The barrier may stand in another cell than what is drawn in its place.
  const drawn = alongBarrier(line, feet);
  for (const cell of all) {
    for (const name of PARTS) {
      const mesh = cell.meshes.get(name);
      if (!mesh || !touches(mesh.geometry, drawn)) continue;
      const whole = mesh.geometry, { position } = whole.attributes, { kept, removed } = cutOut(position.array, whole.index!.array, drawn, DRAWN);
      if (!removed.length) continue;
      const bins = new Map<number, number[]>();
      for (const { corners, at } of removed) { const bin = Math.floor(at / PIECE); bins.set(bin, [...bins.get(bin) ?? [], ...corners]); }
      for (const corners of bins.values()) pieces.push(pieceOf(whole, corners, mesh.material));
      const open = new BufferGeometry();
      for (const [key, attribute] of Object.entries(whole.attributes)) open.setAttribute(key, attribute);
      open.setIndex(new BufferAttribute(position.count > 65535 ? Uint32Array.from(kept) : Uint16Array.from(kept), 1));
      open.boundingBox = whole.boundingBox; open.boundingSphere = whole.boundingSphere;
      mesh.geometry = open;
      undo.push(() => {
        if (mesh.geometry === open) mesh.geometry = whole;
        // It left the picture meanwhile, and only the open one was freed.
        if (!mesh.parent) whole.dispose();
        // The corners belong to the whole one, which goes on being drawn.
        for (const key of Object.keys(open.attributes)) open.deleteAttribute(key);
        open.dispose();
      });
    }
  }
  pieces.sort((a, b) => b.size - a.size).splice(MOST_PIECES).forEach(({ geometry }) => geometry.dispose());
  return { pieces, mend: () => undo.splice(0).forEach(put => put()) };
}

function touches(geometry: BufferGeometry, line: Point[]) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  return line.some(({ x, z }) => x > min.x - 2 && x < max.x + 2 && z > min.z - 2 && z < max.z + 2);
}

/** Some triangles as a body of their own that can fly. */
function pieceOf(from: BufferGeometry, corners: number[], material: Mesh["material"]): Piece {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(from.attributes)) {
    const { array, itemSize, normalized } = attribute as BufferAttribute, own = new (array.constructor as Float32ArrayConstructor)(corners.length * itemSize);
    corners.forEach((corner, i) => { for (let k = 0; k < itemSize; k++) own[i * itemSize + k] = array[corner * itemSize + k]; });
    geometry.setAttribute(name, new BufferAttribute(own, itemSize, normalized));
  }
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!, at = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  geometry.translate(-at.x, -at.y, -at.z);
  return { geometry, material, at, size: min.distanceTo(max) };
}
