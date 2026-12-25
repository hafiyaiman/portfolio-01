import { binTrees, type Tree, type TreeCell } from "./forestCells.ts";

export const TILE = 192;
/** File layout in 32-bit words: version, tiles, moves; per tile its place, lowest height and rows; the moves; two words per plant. */
const VERSION = 1, HEADER = 3, TILE_WORDS = 3;
/** Smallest steps the file can hold: 12 bits of position in a tile, centimetres of height, 1% of size. */
export const POSITION_STEP = TILE / 4096;
const TURN = (Math.PI * 2) / 256;

type Tile = { x: number; z: number; low: number; start: number; count: number };
/** Changes to rows of forest.json: row and centimetres, or row and HIDDEN. */
export type Moves = ReadonlyMap<number, number>;

/** Writes plants, which must already stand on whole position steps, and the changes to forest.json. */
export function packClimbForest(plants: readonly Tree[], moves: Moves): Uint8Array<ArrayBuffer> {
  const tiles = new Map<string, Tree[]>();
  for (const plant of plants) {
    const key = `${Math.floor(plant[0] / TILE)}:${Math.floor(plant[2] / TILE)}`;
    const tile = tiles.get(key);
    if (tile) tile.push(plant); else tiles.set(key, [plant]);
  }
  const words = new Uint32Array(HEADER + tiles.size * TILE_WORDS + moves.size + plants.length * 2);
  words.set([VERSION, tiles.size, moves.size]);
  let head = HEADER, at = HEADER + tiles.size * TILE_WORDS;
  for (const [row, move] of moves) words[at++] = row | (move & 0xffff) << 16;
  for (const [key, rows] of tiles) {
    const [x, z] = key.split(":").map(Number), low = Math.floor(Math.min(...rows.map(row => row[1])));
    words[head++] = (x & 0xffff) | z << 16;
    words[head++] = low;
    words[head++] = rows.length;
    for (const [px, y, pz, scale, yaw, variant] of rows) {
      const height = Math.round((y - low) * 100), size = Math.round(scale * 100);
      if (height > 0xffff || size > 0xff) throw new RangeError(`A plant at ${px}, ${pz} does not fit the file: ${y - low} m, size ${scale}`);
      words[at++] = Math.round((px - x * TILE) / POSITION_STEP) | Math.round((pz - z * TILE) / POSITION_STEP) << 12 | size << 24;
      words[at++] = height | (Math.round(yaw / TURN) & 0xff) << 16 | variant << 24;
    }
  }
  return new Uint8Array(words.buffer);
}

export function readClimbForest(bytes: ArrayBuffer) {
  const words = new Uint32Array(bytes);
  if (words[0] !== VERSION) throw new Error("The climb forest file has an unknown version");
  const tiles: Tile[] = [], moves = new Map<number, number>();
  let start = HEADER + words[1] * TILE_WORDS;
  for (let i = 0; i < words[2]; i++) {
    const word = words[start++];
    moves.set(word & 0xffff, (word | 0) >> 16);
  }
  for (let i = 0; i < words[1]; i++) {
    const at = HEADER + i * TILE_WORDS, place = words[at] | 0, count = words[at + 2];
    tiles.push({ x: place << 16 >> 16, z: place >> 16, low: words[at + 1] | 0, start, count });
    start += count * 2;
  }
  const plantsOf = ({ x, z, low, start, count }: Tile) => Array.from({ length: count }, (_, i): Tree => {
    const a = words[start + i * 2], b = words[start + i * 2 + 1];
    return [x * TILE + (a & 0xfff) * POSITION_STEP, low + (b & 0xffff) / 100, z * TILE + (a >>> 12 & 0xfff) * POSITION_STEP,
      (a >>> 24) / 100, (b >>> 16 & 0xff) * TURN, b >>> 24];
  });
  return { tiles, moves, plantsOf };
}
export type ClimbForest = ReturnType<typeof readClimbForest>;

/** Tiles this close must be there before the next frame. */
const URGENT = 250, AHEAD = 100, KEEP = 300;
/** A cell shows its full detail as soon as one corner is near. Weak machines see so little that small cells save triangles; far views have too many cells for that. */
const cellSize = (viewDistance: number) => (viewDistance < 500 ? TILE / 6 : TILE / 4);

/** Unpacks the plants around the camera and drops them again behind it. */
export class ForestTiles {
  private readonly forest: ClimbForest;
  private readonly live = new Map<Tile, TreeCell[]>();

  constructor(forest: ClimbForest) {
    this.forest = forest;
  }

  /** Cells to add and remove, or null when nothing changed. One distant tile at a time, so no frame unpacks many. */
  update(x: number, z: number, viewDistance: number): { added: TreeCell[]; removed: Set<TreeCell> } | null {
    const added: TreeCell[] = [], removed = new Set<TreeCell>();
    let next: Tile | null = null, nearest = viewDistance + AHEAD;
    const open = (tile: Tile) => {
      const cells = binTrees(this.forest.plantsOf(tile), cellSize(viewDistance));
      this.live.set(tile, cells);
      added.push(...cells);
    };
    for (const tile of this.forest.tiles) {
      const distance = Math.hypot(Math.max(tile.x * TILE - x, 0, x - (tile.x + 1) * TILE), Math.max(tile.z * TILE - z, 0, z - (tile.z + 1) * TILE));
      const cells = this.live.get(tile);
      if (cells) {
        if (distance <= viewDistance + KEEP) continue;
        this.live.delete(tile);
        for (const cell of cells) removed.add(cell);
      } else if (distance <= Math.min(URGENT, viewDistance)) open(tile);
      else if (distance < nearest) {
        nearest = distance;
        next = tile;
      }
    }
    if (next && !added.length) open(next);
    return added.length || removed.size ? { added, removed } : null;
  }
}
