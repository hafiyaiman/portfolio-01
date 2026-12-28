import { Box3, Frustum, Matrix4, Quaternion, Vector3, type Camera } from "three";
import type { RoadFrame } from "../environment/climb.ts";
import { ROAD_LENGTH, roadFrame } from "../environment/track.ts";
import type { Level } from "../graphics/quality";
import { BLOCKED_TREES } from "./blockedTrees.ts";

/** x, y, z, scale, yaw, variant: one row of forest.json, plants.bin or a climb tile. */
export type Tree = readonly [number, number, number, number, number, number];
export type TreeDetail = "near" | "mid" | "far";
export type PlantKind = "tree" | "clump" | "undergrowth" | "verge";
/** Plants of one variant in one cell: instance matrices for the plants each level keeps. */
export type TreeBatch = { variant: number; matrices: Record<Level, Float32Array> };
export type TreeCell = { kind: PlantKind; bounds: Box3; batches: TreeBatch[] };

export const TREE_DETAILS: readonly TreeDetail[] = ["near", "mid", "far"];
export const TREES: readonly number[] = [0, 1, 2, 3, 10];
export const CLUMPS: readonly number[] = [8, 9];
export const VERGE = 11;
const EMERGENT = 1;
export const CONIFER = 10;

/** Height at scale 1, and the radius of the ground its crown hides. */
const PLANTS: readonly { kind: PlantKind; height: number; radius: number }[] = [
  { kind: "tree", height: 14, radius: 5.2 },
  { kind: "tree", height: 19, radius: 6 },
  { kind: "tree", height: 12, radius: 4.4 },
  { kind: "tree", height: 16, radius: 4.7 },
  { kind: "undergrowth", height: 4.2, radius: 2.4 },
  { kind: "undergrowth", height: 6, radius: 2.7 },
  { kind: "undergrowth", height: 2.4, radius: 1.7 },
  { kind: "undergrowth", height: 3.5, radius: 1.8 },
  { kind: "clump", height: 10.6, radius: 6.2 },
  { kind: "clump", height: 11, radius: 6.3 },
  { kind: "tree", height: 15, radius: 2.8 },
  { kind: "verge", height: 0.7, radius: 1.4 },
];
export const TREE_VARIANTS = PLANTS.length;
export const plantKind = (variant: number) => PLANTS[variant].kind;
export const treeTop = (variant: number) => PLANTS[variant].height;
export const crownRadius = (variant: number) => PLANTS[variant].radius;

/**
 * Metres from the camera to a cell's bounds, and the share of trees drawn. Near trees also cast shadows, so they cost
 * twice. Undergrowth grows in dense bands beside the road, so it has its own share, `bushes`. It and the verge plants
 * stop at their own distance; clumps always stay, or the forest would show holes.
 */
export const VEGETATION: Record<Level, { near: number; mid: number; density: number; bushes: number; undergrowth: number; verge: number }> = {
  potato: { near: 0, mid: 35, density: 0.52, bushes: 0.27, undergrowth: 35, verge: 35 },
  low: { near: 0, mid: 60, density: 0.85, bushes: 0.65, undergrowth: 120, verge: 45 },
  medium: { near: 0, mid: 110, density: 1, bushes: 0.8, undergrowth: 180, verge: 60 },
  high: { near: 20, mid: 160, density: 1, bushes: 0.72, undergrowth: 160, verge: 75 },
  ultra: { near: 30, mid: 200, density: 1, bushes: 1, undergrowth: 320, verge: 100 },
};

// Extents at scale 1 that cover every model of a kind.
const EXTENTS: Record<PlantKind, { radius: number; height: number }> = {
  tree: { radius: 8.5, height: 19.5 },
  clump: { radius: 9.5, height: 11.5 },
  undergrowth: { radius: 3.6, height: 6.5 },
  verge: { radius: 2, height: 1 },
};
// Shadows and reflections still need trees that are close but out of view.
const ALWAYS_VISIBLE = 60;
const REFLECTED = 80;
const FRUSTUM_MARGIN = (5 * Math.PI) / 180; // each side, so 10 degrees in total
// Moving or turning less than this stays inside the margin above, so the last choice still holds.
const SETTLED_DISTANCE = 2, SETTLED_TURN = Math.cos((1.5 * Math.PI) / 180);
const UP = new Vector3(0, 1, 0);

/** Road distance and side (1 is right) where the forest opens onto a valley or a far ridge. */
export const OPENINGS: readonly (readonly [distance: number, side: number])[] = [
  [310, 1], [870, -1], [1150, -1], [1470, 1], [1770, 1], [2470, -1], [3050, -1], [4230, 1], [4470, 1], [4810, -1],
  [4990, 1], [5190, 1], [5450, 1], [5690, 1], [5870, 1], [6450, -1], [6630, 1], [6950, 1], [7190, -1], [7550, 1],
  [7790, 1], [8010, 1], [8270, 1], [8530, -1], [8950, 1], [9130, 1], [9310, 1], [9570, 1], [9770, -1], [10130, 1],
];
/** Road distances from which the terrain lets a driver see a First World tower. */
export const RESORT_VIEWS: readonly number[] = [2100, 2200, 2300, 2950, 3200, 3300, 3950, 4100, 4850, 4950, 5050, 5150];
const RESORT = { x: 1130, z: -1530, radius: 850 };
const TOWER = { x: 1085, y: 500, z: -1730 };

type Opening = { x: number; z: number; eye: number; outX: number; outZ: number; alongX: number; alongZ: number };
type Place = { x: number; y: number; z: number };
type ResortView = { x: number; z: number; eye: number; rise: number; reach: number; toX: number; toZ: number; widest: number };
export type Views = { openings: readonly Opening[]; resort: readonly ResortView[] };

/** The view to one side (1 is right) at a distance along a road. */
export function openingAt(frameAt: (distance: number) => RoadFrame, distance: number, side: number): Opening {
  const frames = [-20, 0, 20].map(step => frameAt(distance + step));
  const { point, right, tangent } = frames[1];
  return { x: point.x, z: point.z, eye: Math.min(...frames.map(frame => frame.point.y)) + 2.4, outX: right.x * side, outZ: right.z * side, alongX: tangent.x, alongZ: tangent.z };
}

/** The view from a road point to a tower, kept open at most `widest` metres to each side. */
export function resortViewAt({ x, y, z }: Place, widest: number, target: Place = TOWER): ResortView {
  const reach = Math.hypot(target.x - x, target.z - z);
  return { x, z, eye: y + 3, rise: (target.y - y - 3) / reach, reach, toX: (target.x - x) / reach, toZ: (target.z - z) / reach, widest };
}

/** Highest a plant on this ground may reach without closing a view, or Infinity where there is none to close. */
export function lowestView({ openings, resort }: Views, x: number, ground: number, z: number) {
  let limit = Infinity;
  for (const { x: ox, z: oz, eye, outX, outZ, alongX, alongZ } of openings) {
    const dx = x - ox, dz = z - oz, out = dx * outX + dz * outZ, along = dx * alongX + dz * alongZ;
    // Widens with distance like the view itself.
    if (out < 9 || out > 170 || along < -35 - out * 0.5 || along > 60 + out * 0.9) continue;
    limit = Math.min(limit, eye - 0.05 * Math.hypot(dx, dz));
  }
  for (const { x: ox, z: oz, eye, rise, reach, toX, toZ, widest } of resort) {
    const dx = x - ox, dz = z - oz, along = dx * toX + dz * toZ;
    if (along < 9 || along > reach || Math.abs(dx * toZ - dz * toX) > Math.min(widest, 8 + along * 0.12)) continue;
    limit = Math.min(limit, eye + rise * along);
  }
  // Ground that hides the view itself keeps its forest.
  return ground > limit - 1 ? Infinity : limit;
}

const lapFrame = (distance: number) => roadFrame(distance / ROAD_LENGTH);
const loopViews: Views = {
  openings: OPENINGS.map(([distance, side]) => openingAt(lapFrame, distance, side)),
  resort: RESORT_VIEWS.map(distance => resortViewAt(lapFrame(distance).point, Infinity)),
};
/** `lowestView` for the views of the loop. */
export const viewLimit = (x: number, ground: number, z: number) => lowestView(loopViews, x, ground, z);

/** Even, repeatable numbers from 0 to 1. The first keeps a lower density a subset of a higher one. */
const keepOrder = (index: number) => (index * 0.6180339887498949) % 1;
const share = (index: number) => (index * 0.7548776662466927 + 0.31) % 1;

/** Marks a row of forest.json that does not grow beside the climb. */
export const HIDDEN = -32768;

/** What grows from a row of forest.json on ground at height `y`. */
export function loopVariant([x, , z, , , original]: Tree, index: number, y: number) {
  const roll = share(index);
  let variant = original;
  if (variant === EMERGENT && roll < 0.6) variant = roll < 0.2 ? 0 : roll < 0.4 ? 2 : 3;
  if ((variant === 4 || variant === 5) && roll < 0.55) variant = roll < 0.12 ? 7 : 6;
  if (variant < 4 && y > 250) {
    const closeness = 1 - Math.hypot(x - RESORT.x, z - RESORT.z) / RESORT.radius;
    if (share(index * 3 + 1) < Math.min(0.4, closeness * 0.7)) variant = CONIFER;
  }
  return variant;
}

/**
 * Fits the trees of forest.json to the scenery: rarer emergents, conifers near the resort, open views, and none in walls
 * or buildings. `moves` holds the centimetres by which the climb raised the ground under a row, or HIDDEN.
 */
export function prepareTrees(trees: readonly Tree[], moves: ReadonlyMap<number, number> = new Map()): Tree[] {
  const blocked = new Set(BLOCKED_TREES);
  return trees.flatMap((tree, index): Tree[] => {
    const move = moves.get(index) ?? 0;
    if (blocked.has(index) || move === HIDDEN) return [];
    const [x, before, z, scale, yaw] = tree, y = before + move / 100, variant = loopVariant(tree, index, y);
    return y + treeTop(variant) * scale > viewLimit(x, y, z) ? [] : [[x, y, z, scale, yaw, variant]];
  });
}

/** Rows of plants.bin. */
export function readPlants(bytes: ArrayBuffer): Tree[] {
  const values = new Float32Array(bytes);
  return Array.from({ length: values.length / 6 }, (_, i) => Array.from(values.subarray(i * 6, i * 6 + 6)) as unknown as Tree);
}

/** Small cells keep full-detail trees close to the bands above; larger ones drag in distant neighbours. */
export function binTrees(trees: readonly Tree[], size = 48): TreeCell[] {
  const bins = new Map<string, { kind: PlantKind; bounds: Box3; variants: Map<number, number[]> }>();
  trees.forEach(([x, y, z, scale, , variant], index) => {
    const kind = plantKind(variant), key = `${kind}:${Math.floor(x / size)}:${Math.floor(z / size)}`;
    let bin = bins.get(key);
    if (!bin) bins.set(key, bin = { kind, bounds: new Box3(), variants: new Map() });
    const radius = EXTENTS[kind].radius * scale;
    bin.bounds.expandByPoint(new Vector3(x - radius, y - 1.3 * scale, z - radius));
    bin.bounds.expandByPoint(new Vector3(x + radius, y + EXTENTS[kind].height * scale, z + radius));
    const list = bin.variants.get(variant);
    if (list) list.push(index); else bin.variants.set(variant, [index]);
  });

  const matrix = new Matrix4(), position = new Vector3(), turn = new Quaternion(), size3 = new Vector3();
  return Array.from(bins.values(), ({ kind, bounds, variants }) => ({
    kind,
    bounds,
    batches: Array.from(variants, ([variant, indices]) => {
      // Sorted by density, so every level is the start of one shared array.
      indices.sort((a, b) => keepOrder(a) - keepOrder(b));
      const all = new Float32Array(indices.length * 16);
      indices.forEach((index, i) => {
        const [x, y, z, scale, yaw] = trees[index];
        matrix.compose(position.set(x, y, z), turn.setFromAxisAngle(UP, yaw), size3.setScalar(scale)).toArray(all, i * 16);
      });
      const keep = (level: Level) => {
        const density = kind === "clump" ? 1 : kind === "undergrowth" ? VEGETATION[level].bushes : VEGETATION[level].density;
        const kept = indices.findIndex(index => keepOrder(index) >= density);
        return kept < 0 ? all : all.subarray(0, kept * 16);
      };
      return { variant, matrices: { potato: keep("potato"), low: keep("low"), medium: keep("medium"), high: keep("high"), ultra: keep("ultra") } };
    }),
  }));
}

export function treeDetail(distance: number, level: Level, viewDistance: number, kind: PlantKind = "tree"): TreeDetail | null {
  const { near, mid, undergrowth, verge } = VEGETATION[level];
  if (distance > viewDistance || (kind === "undergrowth" && distance > undergrowth) || (kind === "verge" && distance > verge)) return null;
  // Clumps have no near model.
  if (distance < near) return kind === "clump" ? "mid" : "near";
  return distance < mid ? "mid" : "far";
}

/** Chooses the detail of every cell for the current camera without allocating. */
export class ForestView {
  details: (TreeDetail | null)[];
  /** Cells the car reflects. Always the lightest model: a reflection is small and curved. */
  reflected: ("far" | null)[];
  cells: readonly TreeCell[];
  private stale = false;
  private readonly changed = { near: true, mid: true, far: true, reflected: true };
  /** Details that lost trees with a removed cell since the last update. */
  private readonly lost = { near: false, mid: false, far: false, reflected: false };
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly eye = new Vector3();
  private readonly forward = new Vector3();
  private readonly settled = { eye: new Vector3(), forward: new Vector3(), viewDistance: 0, width: 0, height: 0 };
  private level: Level | null = null;

  constructor(cells: readonly TreeCell[]) {
    this.cells = cells;
    this.details = cells.map(() => null);
    this.reflected = cells.map(() => null);
  }

  /** Swaps cells in and out while driving. The rest keep their detail, so their buffers stay valid until the next update. */
  replace(removed: ReadonlySet<TreeCell>, added: readonly TreeCell[]) {
    const { lost } = this;
    const kept = this.cells.flatMap((cell, i) => {
      if (!removed.has(cell)) return [i];
      const detail = this.details[i];
      if (detail) lost[detail] = true;
      if (this.reflected[i]) lost.reflected = true;
      return [];
    });
    this.details = [...kept.map(i => this.details[i]), ...added.map(() => null)];
    this.reflected = [...kept.map(i => this.reflected[i]), ...added.map(() => null)];
    this.cells = [...kept.map(i => this.cells[i]), ...added];
    this.stale = true;
  }

  /** Returns which details gained or lost trees. The result is reused by the next call. */
  update(camera: Camera, level: Level, viewDistance: number): Readonly<Record<TreeDetail | "reflected", boolean>> {
    const { changed, details, reflected, cells, eye, forward, settled } = this;
    // A new level can change density, so every buffer is stale even if no cell changes detail.
    const all = level !== this.level;
    for (const key of ["near", "mid", "far", "reflected"] as const) {
      changed[key] = all || this.lost[key];
      this.lost[key] = false;
    }
    this.level = level;
    // The renderer refreshes the camera matrices only when it draws, which is after this.
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(forward);
    const width = camera.projectionMatrix.elements[0], height = camera.projectionMatrix.elements[5];
    if (!all && !this.stale && settled.viewDistance === viewDistance && settled.width === width && settled.height === height &&
      settled.eye.distanceTo(eye) < SETTLED_DISTANCE && settled.forward.dot(forward) > SETTLED_TURN) return changed;
    this.stale = false;
    settled.eye.copy(eye);
    settled.forward.copy(forward);
    settled.viewDistance = viewDistance;
    settled.width = width;
    settled.height = height;
    this.widenFrustum(camera);
    for (let i = 0; i < cells.length; i++) {
      const { bounds, kind } = cells[i];
      const distance = bounds.distanceToPoint(eye);
      const reflection = distance <= REFLECTED && (kind === "tree" || kind === "clump") ? "far" : null;
      if (reflection !== reflected[i]) {
        reflected[i] = reflection;
        changed.reflected = true;
      }
      let detail = treeDetail(distance, level, viewDistance, kind);
      if (detail && (distance > ALWAYS_VISIBLE || kind === "verge") && !this.frustum.intersectsBox(bounds)) detail = null;
      const previous = details[i];
      if (detail === previous) continue;
      if (previous) changed[previous] = true;
      if (detail) changed[detail] = true;
      details[i] = detail;
    }
    return changed;
  }

  private widenFrustum(camera: Camera) {
    const projection = this.matrix.copy(camera.projectionMatrix), e = projection.elements;
    e[0] = 1 / Math.tan(Math.atan(1 / e[0]) + FRUSTUM_MARGIN);
    e[5] = 1 / Math.tan(Math.atan(1 / e[5]) + FRUSTUM_MARGIN);
    this.frustum.setFromProjectionMatrix(projection.multiply(camera.matrixWorldInverse));
  }
}

/** Counts the plants of every cell shown at `detail`, by variant. */
export function countInstances(cells: readonly TreeCell[], details: readonly (TreeDetail | null)[], detail: TreeDetail, level: Level, counts: number[]) {
  counts.fill(0);
  for (let i = 0; i < cells.length; i++) if (details[i] === detail) for (const { variant, matrices } of cells[i].batches) counts[variant] += matrices[level].length / 16;
}

/** Plants to make room for: the next size up, so a buffer grows a few times and then stays. */
export function roomFor(count: number, room: number) {
  if (count <= room) return room;
  return 2 ** Math.ceil(Math.log2(Math.max(64, count * 1.2)));
}

/** Packs the matrices of every cell shown at `detail` into one buffer per variant and sets the tree counts. */
export function fillInstances(cells: readonly TreeCell[], details: readonly (TreeDetail | null)[], detail: TreeDetail, level: Level, buffers: readonly Float32Array[], counts: number[]) {
  counts.fill(0);
  for (let i = 0; i < cells.length; i++) {
    if (details[i] !== detail) continue;
    const { batches } = cells[i];
    for (let b = 0; b < batches.length; b++) {
      const { variant, matrices } = batches[b];
      // No model for this detail.
      if (!buffers[variant].length) continue;
      buffers[variant].set(matrices[level], counts[variant] * 16);
      counts[variant] += matrices[level].length / 16;
    }
  }
}
