import { DataTexture, FloatType, NearestFilter, RGBAFormat } from "three";

/** Metres: how far a lamp reaches, and the side of the squares of ground that know their lamps. */
export const REACH = 32, SQUARE = 12;
/** The most lamps of one square, in texels of four. */
export const PER_SQUARE = 12, TEXELS = PER_SQUARE / 4;
/** Where more than this many heads hang round one, as in the car parks, they share their light, and those within METRES of each other are one lamp. */
const CROWD = { heads: 6, round: 20, metres: 12 };

type Lamp = { x: number; y: number; z: number; share: number; heads: number[] };

/** Heads as lamps: each its own, but in a crowd a few of them together. */
export function lampsOf(heads: ArrayLike<number>): Lamp[] {
  const count = Math.floor(heads.length / 3), lamps: (Lamp & { crowd: number })[] = [];
  const away = (i: number, x: number, y: number, z: number) => Math.hypot(heads[i * 3] - x, heads[i * 3 + 1] - y, heads[i * 3 + 2] - z);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [heads[i * 3], heads[i * 3 + 1], heads[i * 3 + 2]];
    let round = 0;
    for (let k = 0; k < count; k++) if (away(k, x, y, z) < CROWD.round) round++;
    const share = Math.min(1, CROWD.heads / round), near = share < 1 && lamps.find(lamp => lamp.crowd && Math.hypot(lamp.x - x, lamp.y - y, lamp.z - z) < CROWD.metres);
    if (!near) { lamps.push({ x, y, z, share, heads: [i], crowd: share < 1 ? 1 : 0 }); continue; }
    const n = near.heads.length;
    near.x += (x - near.x) / (n + 1); near.y += (y - near.y) / (n + 1); near.z += (z - near.z) / (n + 1);
    near.share = (near.share * n + share) / (n + 1);
    near.heads.push(i);
  }
  return lamps;
}

/** Every lamp of the mountain in one picture for the graphics card: first the lamps as x, y, z and strength, then for each square of
 * ground the numbers of the lamps that reach it, strongest first, counted from 1. So a place has its light wherever one looks from. */
export class LampMap {
  readonly texture: DataTexture;
  /** West and north end, and how many squares there are each way. */
  readonly area: [number, number, number, number];
  /** Rows of lamps before the squares. */
  readonly rows: number;
  private readonly lamps: Lamp[];
  private readonly first: Float32Array;
  private last: Float32Array;
  private readonly data: Float32Array;

  constructor(heads: Float32Array) {
    const lamps = this.lamps = lampsOf(heads);
    this.first = heads.slice();
    this.last = heads.slice();
    let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity;
    for (const { x, z } of lamps) { west = Math.min(west, x); east = Math.max(east, x); north = Math.min(north, z); south = Math.max(south, z); }
    if (!lamps.length) west = north = east = south = 0;
    west -= REACH; north -= REACH;
    const wide = Math.ceil((east + REACH - west) / SQUARE), long = Math.ceil((south + REACH - north) / SQUARE), width = wide * TEXELS;
    this.area = [west, north, wide, long];
    this.rows = Math.max(1, Math.ceil(lamps.length / width));
    const data = this.data = new Float32Array(width * (this.rows + long) * 4), found = new Map<number, { id: number; strength: number }[]>();
    lamps.forEach(({ x, z, share, heads: { length } }, id) => {
      for (let column = Math.floor((x - REACH - west) / SQUARE); column <= (x + REACH - west) / SQUARE; column++) for (let row = Math.floor((z - REACH - north) / SQUARE); row <= (z + REACH - north) / SQUARE; row++) {
        if (column < 0 || row < 0 || column >= wide || row >= long) continue;
        const left = west + column * SQUARE, top = north + row * SQUARE;
        const squared = Math.max(left - x, x - left - SQUARE, 0) ** 2 + Math.max(top - z, z - top - SQUARE, 0) ** 2;
        if (squared >= REACH * REACH) continue;
        const at = row * wide + column, list = found.get(at) ?? [];
        list.push({ id, strength: length * share * (1 - squared / (REACH * REACH)) ** 2 / (squared + 80) });
        found.set(at, list);
      }
    });
    for (const [at, list] of found) {
      list.sort((a, b) => b.strength - a.strength || a.id - b.id);
      const from = (this.rows * width + Math.floor(at / wide) * width + (at % wide) * TEXELS) * 4;
      list.slice(0, PER_SQUARE).forEach(({ id }, i) => { data[from + i] = id + 1; });
    }
    this.texture = new DataTexture(data, width, this.rows + long, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    lamps.forEach((lamp, id) => this.write(lamp, id, heads));
    this.texture.needsUpdate = true;
  }

  private write({ x, y, z, share, heads: own }: Lamp, id: number, heads: ArrayLike<number>) {
    // A head that was put out is far below the ground.
    const burning = own.filter(i => heads[i * 3 + 1] > this.first[i * 3 + 1] - 100).length;
    const strength = burning * share, changed = this.data[id * 4 + 3] !== Math.fround(strength);
    this.data.set([x, y, z, strength], id * 4);
    return changed;
  }

  /** Follows lamps that were put out or lit again, and sends only those to the graphics card. */
  follow(heads: Float32Array) {
    let some = false;
    this.lamps.forEach((lamp, id) => {
      if (!lamp.heads.some(i => heads[i * 3 + 1] !== this.last[i * 3 + 1])) return;
      if (this.write(lamp, id, heads)) { this.texture.addUpdateRange(id * 4, 4); some = true; }
    });
    if (!some) return;
    this.last.set(heads);
    this.texture.needsUpdate = true;
  }

  dispose() { this.texture.dispose(); }
}
