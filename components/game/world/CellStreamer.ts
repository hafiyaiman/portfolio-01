import type { BufferGeometry } from "three";
import { cellDistance, selectCells, type CellEntry, type CellState, type Wanted, type WorldManifest } from "./cells.ts";

export type CellCollider = { name: string; vertices: Float32Array; indices: ArrayLike<number>; friction: number };
export type CellData = {
  key: string;
  drawn: { name: string; geometry: BufferGeometry }[];
  colliders: CellCollider[];
};

type Slot = {
  entry: CellEntry;
  data: CellData | null;
  /** Set while downloading. */
  download: AbortController | null;
  failures: number;
  retryAt: number;
  state: CellState;
};
type Options = {
  manifest: WorldManifest;
  collisions?: boolean;
  /** The signal fires when the cell is no longer wanted. */
  load: (entry: CellEntry, signal: AbortSignal) => Promise<CellData>;
  /** Brings a cell to the wanted state. Return false to continue in the next update. */
  activate: (cell: CellData, wanted: Wanted) => boolean | void;
  deactivate: (key: string) => void;
  /** Milliseconds. */
  now?: () => number;
};

const MAX_DOWNLOADS = 6;
const GROUND_DISTANCE = 40;
/** Metres the car may move before the cells around it are looked up again. */
const NEARBY_REACH = 64;

/** Decides which cells to download, activate and release. Knows nothing about rendering or physics. */
export class CellStreamer {
  private options: Options;
  private now: () => number;
  private slots = new Map<string, Slot>();
  private entries: Map<string, CellEntry>;
  private downloads = 0;
  private pending = false;
  private nearby: { x: number; z: number; cells: CellEntry[] } | null = null;

  constructor(options: Options) {
    this.options = options;
    this.now = options.now ?? (() => performance.now());
    this.entries = new Map(options.manifest.cells.map(cell => [cell.key, cell]));
  }

  /** True while downloads, retries or activations remain, so a paused game knows to keep updating. */
  get busy() {
    return this.pending;
  }

  /** Call once per frame. Activates at most one cell's drawing or collision, and returns whether it did. */
  update(x: number, z: number, vx: number, vz: number, viewDistance: number) {
    const states = new Map(Array.from(this.slots, ([key, slot]) => [key, slot.state]));
    const wanted = selectCells(this.options.manifest, x, z, vx, vz, viewDistance, states, this.options.collisions);
    const keep = new Set(wanted.map(w => w.key));
    for (const key of this.slots.keys()) if (!keep.has(key)) this.release(key);

    let activated = false;
    this.pending = false;
    for (const w of wanted) {
      let slot = this.slots.get(w.key);
      if (!slot) {
        slot = { entry: this.entries.get(w.key)!, data: null, download: null, failures: 0, retryAt: 0,
          state: { draw: false, collide: false, detail: 1 } };
        this.slots.set(w.key, slot);
      }
      if (!slot.data) {
        this.pending = true;
        if (!slot.download && this.downloads < MAX_DOWNLOADS && this.now() >= slot.retryAt) this.download(slot);
        continue;
      }
      const next = nextState(slot.state, w);
      if (!next) continue;
      this.pending = true;
      if (activated) continue;
      activated = true;
      if (this.options.activate(slot.data, { ...w, ...next }) !== false) slot.state = next;
    }
    return activated;
  }

  /** True when every existing cell near a position has its collision, or is drawn for a scenery-only scene. */
  groundReady(x: number, z: number) {
    // Physics asks on every step, and the mountain has hundreds of cells.
    if (!this.nearby || Math.hypot(x - this.nearby.x, z - this.nearby.z) > NEARBY_REACH)
      this.nearby = { x, z, cells: this.options.manifest.cells.filter(cell => cellDistance(cell, x, z) <= GROUND_DISTANCE + NEARBY_REACH) };
    const needed = this.options.collisions === false ? "draw" : "collide";
    return this.nearby.cells.every(cell =>
      cellDistance(cell, x, z) > GROUND_DISTANCE || this.slots.get(cell.key)?.state[needed] === true);
  }

  dispose() {
    for (const key of this.slots.keys()) this.release(key);
    this.pending = false;
  }

  private release(key: string) {
    const slot = this.slots.get(key);
    if (slot?.data) this.options.deactivate(key);
    if (slot) this.endDownload(slot);
    this.slots.delete(key);
  }

  private download(slot: Slot) {
    const download = slot.download = new AbortController();
    this.downloads++;
    // A released slot is no longer in the map, so its late result is simply dropped.
    this.options.load(slot.entry, download.signal).then(data => {
      if (download.signal.aborted) {
        for (const { geometry } of data.drawn) geometry.dispose();
      } else slot.data = data;
    }, () => {
      slot.retryAt = this.now() + Math.min(8, 2 ** slot.failures) * 1000;
      slot.failures++;
    }).finally(() => this.endDownload(slot));
  }

  /** Frees the slot's place in the download limit. Safe to call twice. */
  private endDownload(slot: Slot) {
    if (!slot.download) return;
    slot.download.abort();
    slot.download = null;
    this.downloads--;
  }
}

/** The next single step towards the wanted state, or null when nothing is left. New collision comes before drawing. */
function nextState(state: CellState, w: Wanted): CellState | null {
  if (w.collide && !state.collide) return { ...state, collide: true };
  if (w.collide === state.collide && w.draw === state.draw && (!w.draw || w.detail === state.detail)) return null;
  return { draw: w.draw, collide: w.collide, detail: w.detail };
}
