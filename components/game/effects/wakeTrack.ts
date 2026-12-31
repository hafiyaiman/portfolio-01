import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from "three";

/** Pieces of one wheel's track, the metres between them, and the seconds after which water has closed over it. */
export const PIECES = 150, APART = 0.7, CLOSES = 4.5;
const WHEELS = 2, ROW = 2;

/** Two strips behind the rear wheels, each a ring of cross rows. A row lies between the piece before it and the one after. */
export class WakeTrack {
  readonly geometry = new BufferGeometry();
  private readonly place = new BufferAttribute(new Float32Array(WHEELS * (PIECES + 1) * ROW * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
  /** Across the strip from -1 to 1, when it was made, how much water moved, and the metres along. */
  private readonly look = new BufferAttribute(new Float32Array(WHEELS * (PIECES + 1) * ROW * 4), 4).setUsage(DynamicDrawUsage) as BufferAttribute;
  private row = 0;
  private along = 0;
  /** When the last piece will be gone. */
  until = 0;

  constructor() {
    const index: number[] = [], rows = PIECES + 1;
    for (let wheel = 0; wheel < WHEELS; wheel++) for (let i = 0; i < rows; i++) {
      const a = (wheel * rows + i) * ROW, b = (wheel * rows + (i + 1) % rows) * ROW;
      index.push(a, a + 1, b + 1, a, b + 1, b);
    }
    for (let i = 0; i < this.look.count; i++) this.look.setXYZW(i, i % 2 ? 1 : -1, -1000, 0, 0);
    this.geometry.setAttribute("position", this.place);
    this.geometry.setAttribute("look", this.look);
    this.geometry.setIndex(index);
  }

  /** Moves the front of both strips, and starts a new piece when `next`. A strength of 0 breaks the track. */
  put(edges: readonly { x: number; y: number; z: number }[], now: number, strength: number, moved: number, next: boolean) {
    const rows = PIECES + 1;
    if (next) { this.row = (this.row + 1) % rows; }
    this.along = (this.along + moved) % 1000;
    for (let wheel = 0; wheel < WHEELS; wheel++) {
      for (let side = 0; side < ROW; side++) {
        const i = (wheel * rows + this.row) * ROW + side, { x, y, z } = edges[wheel * ROW + side];
        this.place.setXYZ(i, x, y, z);
        this.look.setXYZW(i, side ? 1 : -1, now, strength, this.along);
        // The row after the front is the oldest: it must not join the front.
        const old = (wheel * rows + (this.row + 1) % rows) * ROW + side;
        this.place.setXYZ(old, x, y, z);
        this.look.setXYZW(old, side ? 1 : -1, -1000, 0, 0);
      }
    }
    this.place.needsUpdate = this.look.needsUpdate = true;
    if (strength > 0) this.until = now + CLOSES;
  }

  dispose() { this.geometry.dispose(); }
}
