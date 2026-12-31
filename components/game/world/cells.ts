export const CELL_SIZE = 192;

export type CellEntry = {
  key: string;
  // Grid position: cell x covers x * CELL_SIZE up to (x + 1) * CELL_SIZE metres.
  x: number;
  z: number;
  file: string;
  bytes: number;
  bounds: { min: [number, number, number]; max: [number, number, number] };
};
export type WorldManifest = { version: 1; revision: string; cellSize: 192; cells: CellEntry[] };

/** Key of the cell at a position in world metres. */
export function cellKey(x: number, z: number) {
  return `${Math.floor(x / CELL_SIZE)}_${Math.floor(z / CELL_SIZE)}`;
}

/** What a cell shows and collides with. Detail 0 is the full terrain. */
export type CellState = { draw: boolean; collide: boolean; detail: 0 | 1 };
/** Lower priority values load first. */
export type Wanted = CellState & { key: string; priority: number };

const COLLIDE_DISTANCE = 300;
const DETAIL_DISTANCE = 250;
// The shortest view distance belongs to the lightest preset, which cannot afford as much detailed ground.
const SHORT_VIEW = 250, SHORT_DETAIL_DISTANCE = 150;
// How far past its limit a cell keeps its data and collision, so driving along an edge does not reload it.
const KEEP_MARGIN = 100;
// Drawing costs every frame, so it lets go sooner. Still more than a car weaves within the road.
const DRAW_MARGIN = 40;
const LEAD_SECONDS = 2;

/** Horizontal distance from a position to a cell's bounds, 0 inside them. */
export function cellDistance({ bounds: { min, max } }: CellEntry, x: number, z: number) {
  return Math.hypot(Math.max(min[0] - x, 0, x - max[0]), Math.max(min[2] - z, 0, z - max[2]));
}

/** Cells wanted around the car, most urgent first. `loaded` holds the current state of every cell being kept. */
export function selectCells(m: WorldManifest, x: number, z: number, vx: number, vz: number, viewDistance: number, loaded: ReadonlyMap<string, CellState>, collisions = true): Wanted[] {
  const aheadX = x + vx * LEAD_SECONDS, aheadZ = z + vz * LEAD_SECONDS;
  const detailDistance = viewDistance > SHORT_VIEW ? DETAIL_DISTANCE : SHORT_DETAIL_DISTANCE;
  const wanted: Wanted[] = [];
  for (const cell of m.cells) {
    const distance = cellDistance(cell, x, z), now = loaded.get(cell.key);
    const within = (limit: number, held: boolean | undefined, margin = KEEP_MARGIN) => distance <= limit + (held ? margin : 0);
    if (!within(Math.max(viewDistance, collisions ? COLLIDE_DISTANCE : 0), now !== undefined)) continue;
    const collide = collisions && within(COLLIDE_DISTANCE, now?.collide);
    wanted.push({
      key: cell.key,
      collide,
      draw: within(viewDistance, now?.draw, DRAW_MARGIN),
      detail: within(detailDistance, now?.draw && now.detail === 0, DRAW_MARGIN) ? 0 : 1,
      priority: cellDistance(cell, aheadX, aheadZ) + (collide ? 0 : 1e6),
    });
  }
  return wanted.sort((a, b) => a.priority - b.priority);
}
