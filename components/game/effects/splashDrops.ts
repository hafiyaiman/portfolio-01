import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry } from "three";

/** What one splash is: water that jumps up where a drop lands, or a drop that a wheel throws. */
export const CROWN = 0, THROWN = 1;
/** Seconds that each of them lives at most. */
export const LIVES = { [CROWN]: 0.24, [THROWN]: 0.75 };
/** Numbers of one splash: where it begins, when; its speed and what it is; its size and strength. */
const PLACE = 4, WAY = 4, LOOK = 2;

/** Splashes that the graphics card moves. The oldest makes room for the next. */
export class SplashPool {
  readonly geometry = new InstancedBufferGeometry();
  private readonly begin: InstancedBufferAttribute;
  private readonly way: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private next = 0;
  /** When the last splash that was added will be gone. */
  until = 0;
  readonly most: number;

  constructor(most: number) {
    this.most = most;
    const attribute = (size: number) => new InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.begin = attribute(PLACE);
    this.way = attribute(WAY);
    this.look = attribute(LOOK);
    // Long ago, so none of them shows.
    for (let i = 0; i < most; i++) this.begin.setW(i, -1000);
    this.geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geometry.setAttribute("begin", this.begin);
    this.geometry.setAttribute("way", this.way);
    this.geometry.setAttribute("look", this.look);
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.instanceCount = most;
  }

  add(kind: typeof CROWN | typeof THROWN, x: number, y: number, z: number, now: number, size: number, strength: number, vx = 0, vy = 0, vz = 0) {
    const i = this.next;
    this.next = (i + 1) % this.most;
    this.begin.setXYZW(i, x, y, z, now);
    this.way.setXYZW(i, vx, vy, vz, kind);
    this.look.setXY(i, size, strength);
    for (const [each, wide] of [[this.begin, PLACE], [this.way, WAY], [this.look, LOOK]] as const) {
      each.addUpdateRange(i * wide, wide);
      each.needsUpdate = true;
    }
    this.until = now + LIVES[kind];
  }

  /** After a picture has been drawn, the parts that were sent need not be sent again. */
  sent() { for (const each of [this.begin, this.way, this.look]) each.clearUpdateRanges(); }

  dispose() { this.geometry.dispose(); }
}
