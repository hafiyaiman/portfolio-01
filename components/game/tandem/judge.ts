// Scores a tandem run. It reads nothing but the two cars and the line, so two browsers that judge the same packets come to the same number.
import { clamp, FINISH, MARKS, placeOn, START, wrap } from "./tandemLine.ts";

/** One car as the judge sees it. `at` is in ms, on the same clock for both. */
export type Seen = { at: number; x: number; z: number; yaw: number; vx: number; vz: number; wheels: number };
export type Flat = Pick<Seen, "x" | "z" | "yaw">;
type Moving = Flat & Pick<Seen, "vx" | "vz">;

/** Half the size of the S15 in metres. */
export const HALF = { wide: 0.85, long: 2.2 };
export const TICK_MS = 50;
/** Two packets farther apart than this are not judged: no points and no loss. */
const LONGEST_GAP_MS = 250;
/** Metres that have to be driven well for the full build-up, and its most. */
export const BUILD_METRES = 80, MOST_BUILD = 3;
const POINTS_PER_METRE = 10, MARK_POINTS = 150;
/** A chase or a lead that takes longer than this is over, in ms. */
const LONGEST_RUN_MS = 60_000;
/** How long the car behind may take to reach the finish after the leader. */
const FOLLOW_MS = 2500;
/** Seconds of leaning on the other car before nothing more is added. */
const LONG_PUSH = 0.6;
/** Metres a car's middle may be outside the edge line. */
const OFF_TRACK = 1;

function cornersOf({ x, z, yaw }: Flat) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + sin * a * HALF.long + cos * b * HALF.wide, z + cos * a * HALF.long - sin * b * HALF.wide]);
}
/** Metres from body to body, negative by the depth when they overlap, and the direction from `b` to `a`. */
export function between(a: Flat, b: Flat): { gap: number; nx: number; nz: number } {
  const A = cornersOf(a), B = cornersOf(b), best = { gap: -Infinity, nx: 0, nz: 0 };
  for (const { yaw } of [a, b]) for (const [ux, uz] of [[Math.sin(yaw), Math.cos(yaw)], [Math.cos(yaw), -Math.sin(yaw)]]) {
    const p = A.map(([x, z]) => x * ux + z * uz), q = B.map(([x, z]) => x * ux + z * uz), ahead = Math.min(...p) - Math.max(...q), behind = Math.min(...q) - Math.max(...p), gap = Math.max(ahead, behind);
    if (gap > best.gap) { const way = ahead > behind ? 1 : -1; Object.assign(best, { gap, nx: ux * way, nz: uz * way }); }
  }
  if (best.gap <= 0) return best;
  let least = Infinity;
  const toSide = ([x, z]: number[], [ax, az]: number[], [bx, bz]: number[]) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - ax - t * dx, z - az - t * dz); };
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) least = Math.min(least, toSide(A[i], B[k], B[(k + 1) % 4]), toSide(B[i], A[k], A[(k + 1) % 4]));
  return { ...best, gap: least };
}

/** Degrees between where a car points and where it goes. */
export const slipOf = ({ yaw, vx, vz }: Moving) => Math.hypot(vx, vz) < 1 ? 0 : wrap(yaw - Math.atan2(vx, vz)) * 180 / Math.PI;
/** 0 for a car on grip, 1 for one that slides. Full from 18 degrees, because keys hold no steady 40. */
export function sliding(car: Moving & Pick<Seen, "wheels">) {
  const slip = Math.abs(slipOf(car));
  return car.wheels < 3 ? 0 : clamp((slip - 10) / 8, 0, 1) * clamp((80 - slip) / 10, 0, 1) * clamp((Math.hypot(car.vx, car.vz) - 6) / 2, 0, 1);
}
/** 1 with the doors within 0.6 m, 0 from 4 m on. Nose to tail counts half as much as side by side. */
export function closeness(a: Flat, b: Flat) {
  const { gap } = between(a, b), near = clamp((4 - Math.max(0, gap)) / 3.4, 0, 1) ** 2;
  const heading = Math.atan2(Math.sin(a.yaw) + Math.sin(b.yaw), Math.cos(a.yaw) + Math.cos(b.yaw)), along = Math.abs((a.x - b.x) * Math.sin(heading) + (a.z - b.z) * Math.cos(heading));
  return { gap, close: near * (0.5 + 0.5 * clamp((1 - along / (2 * HALF.long)) / 0.25, 0, 1)) };
}

/** What a run without a mistake would score, leaving out the marks. */
export const PERFECT = POINTS_PER_METRE * (2 * BUILD_METRES + MOST_BUILD * (FINISH - BUILD_METRES));

/** Between two packets. "lost" when too much is missing. */
function seenAt(all: readonly Seen[], time: number): Seen | "lost" | null {
  let i = all.length - 1;
  while (i >= 0 && all[i].at > time) i--;
  const a = all[i], b = all[i + 1];
  if (!a || !b) return null;
  if (b.at - a.at > LONGEST_GAP_MS) return "lost";
  const span = (b.at - a.at) / 1000, s = (time - a.at) / 1000 / span, s2 = s * s, s3 = s2 * s;
  const curve = (p: number, v: number, q: number, w: number) => (2 * s3 - 3 * s2 + 1) * p + (s3 - 2 * s2 + s) * span * v + (3 * s2 - 2 * s3) * q + (s3 - s2) * span * w;
  return { at: time, x: curve(a.x, a.vx, b.x, b.vx), z: curve(a.z, a.vz, b.z, b.vz), yaw: a.yaw + wrap(b.yaw - a.yaw) * s, vx: a.vx + (b.vx - a.vx) * s, vz: a.vz + (b.vz - a.vz) * s, wheels: Math.min(a.wheels, b.wheels) };
}

/** Judges one run. Car 0 leads and car 1 chases, whoever drives them. */
export class TandemJudge {
  points = 0;
  /** From 1 to MOST_BUILD. */
  build = 1;
  done = false;
  /** Share of the ticks for which packets were missing. */
  get missing() { return this.ticks ? this.lost / this.ticks : 0; }
  /** What was made of the last tick, for the words on the screen. */
  last = { close: 0, both: 0, push: 0, off: false, gap: 9, slides: [0, 0] as [lead: number, chase: number], driving: false };
  marks = new Set<number>();

  private time: number;
  private ticks = 0;
  private lost = 0;
  private held = 0;
  private quiet = 0;
  private push = 0;
  private far: number = START;
  private finishedAt: number | null = null;
  private near: [number, number] = [START, START];
  private seen: [Seen[], Seen[]] = [[], []];
  private readonly go: number;
  private readonly goal: number;

  /** `goal` is the closeness that counts as full. A driver who keeps a distance on purpose has a lower one. */
  constructor(go: number, goal = 1) {
    this.go = this.time = go;
    this.goal = goal;
  }

  add(who: 0 | 1, car: Seen) {
    if (this.done) return;
    const all = this.seen[who], latest = all[all.length - 1];
    if (latest && car.at <= latest.at) return;
    all.push(car);
    // Strictly later: a packet on the very tick would reach the other browser in another order.
    while (!this.done && this.seen.every(cars => cars.length > 0 && cars[cars.length - 1].at > this.time + TICK_MS)) this.tick(this.time += TICK_MS);
    for (const cars of this.seen) while (cars.length > 2 && cars[1].at < this.time) cars.shift();
  }

  private tick(time: number) {
    const seconds = TICK_MS / 1000, lead = seenAt(this.seen[0], time), chase = seenAt(this.seen[1], time);
    this.ticks++;
    if (time - this.go > LONGEST_RUN_MS) this.done = true;
    if (!lead || !chase || lead === "lost" || chase === "lost") { this.lost++; return; }
    const first = placeOn(lead.x, lead.z, this.near[0]), second = placeOn(chase.x, chase.z, this.near[1]);
    const off = [first, second].some(({ left, half }) => Math.abs(left) > half + OFF_TRACK);
    // A car beside the track gains no road, so circling in the middle earns nothing.
    if (Math.abs(first.left) <= first.half + OFF_TRACK) this.near[0] = first.s;
    if (Math.abs(second.left) <= second.half + OFF_TRACK) this.near[1] = second.s;
    const gained = off ? 0 : clamp(first.s - this.far, 0, 1.5);
    if (!off) this.far = Math.max(this.far, first.s);
    const { gap, close } = closeness(lead, chase), slides: [number, number] = [sliding(lead), sliding(chase)], both = Math.min(...slides), alike = 1 - clamp((Math.abs(slipOf(lead) - slipOf(chase)) - 10) / 30, 0, 1), behind = clamp((3 - (second.s - first.s)) / 2, 0, 1);
    // Leaning fills it quickly, and it empties slowly, so touching on and off is no way round it.
    this.push = clamp(this.push + (gap <= 0.05 ? seconds : -seconds / 3), 0, 1.2);
    const full = Math.min(1, close / this.goal), quality = off || this.push > LONG_PUSH ? 0 : full * both * behind * (0.75 + 0.25 * alike);
    const scoring = first.s > 0 && first.s < FINISH;
    if (scoring) {
      if (quality >= 0.1) { this.quiet = 0; this.held += quality * gained; }
      // A change of direction goes through no angle at all. That much is waited for.
      else if ((this.quiet += seconds) > 1.5) this.held -= BUILD_METRES * seconds;
      if ([lead, chase].some(car => Math.abs(slipOf(car)) > 90 || Math.hypot(car.vx, car.vz) < 3)) this.held = 0;
      this.held = clamp(this.held, 0, BUILD_METRES);
      this.build = 1 + (MOST_BUILD - 1) * this.held / BUILD_METRES;
      this.points += POINTS_PER_METRE * quality * gained * this.build;
      if (quality > 0) MARKS.forEach((mark, i) => {
        if (this.marks.has(i) || first.s < mark.from - 3 || first.s > mark.to + 3 || both < 0.5) return;
        const end = mark.end === "tail" ? -HALF.long : HALF.long, at = placeOn(lead.x + Math.sin(lead.yaw) * end, lead.z + Math.cos(lead.yaw) * end, first.s);
        if (at.s < mark.from || at.s > mark.to || at.left < mark.low || at.left > mark.high) return;
        this.marks.add(i);
        this.points += MARK_POINTS * full * this.build;
      });
    }
    this.last = { close: full, both, push: this.push, off, gap, slides, driving: scoring };
    if (first.s >= FINISH) this.finishedAt ??= time;
    if (this.finishedAt !== null && (second.s >= FINISH || time - this.finishedAt >= FOLLOW_MS)) this.done = true;
  }
}
