import { Vector3 } from "three";
import { CLIMB_LENGTH, climbSurfaceAt } from "../environment/climb.ts";
import { ROUTE_LENGTH, routeFrame } from "../environment/route.ts";
import { plazaExtra } from "../environment/toll.ts";
import { ROAD_WIDTH } from "../environment/track.ts";
import type { Probes } from "./clearView.ts";
import { LENS, type Pose } from "./driftRig.ts";
import { wrapped, type Slide } from "./slideReader.ts";
import { Spring } from "./spring.ts";

const DEGREE = Math.PI / 180;
/** Seconds that a shot lasts, and that it may go on while the car is hidden. */
const SHORTEST = 3.5, LONGEST = 9, HIDDEN = 0.4;
/** Metres outside the road, and past the car at which a roadside shot ends. */
const OUTSIDE = 1.5, PAST = 45;
const TELE = 20, WIDE = 65;
/** Seconds between two looks for a place beside the road. */
const SEARCHES = 0.5;
const TRACKING = [
  { off: 35, distance: 7, height: 1.1 }, { off: 80, distance: 6.5, height: 0.9 }, { off: 140, distance: 7.5, height: 1.3 },
];

/** Films a drive like television: fixed places beside the road, and shots that go along with the car. */
export class ReplayDirector {
  /** Whether this frame belongs to another shot than the one before. */
  cut = false;
  /** `side` is that of `right` of the road: 1 or -1. */
  readonly shot: { kind: "roadside" | "tracking"; side: number } = { kind: "tracking", side: 1 };
  private readonly pose: Pose = { position: new Vector3(), look: new Vector3(), roll: 0, fov: LENS.calm };
  private readonly random: () => number;
  private readonly place = new Vector3();
  private readonly eye = new Vector3();
  private readonly aim = [new Spring(), new Spring(), new Spring()];
  private readonly way = new Spring();
  private readonly lens = new Spring(LENS.calm);
  private started = false;
  private seconds = 0;
  private lasts = 0;
  private hidden = 0;
  private searched = Infinity;
  private track = 0;
  private trackSide = 1;
  private sides = [0, 0];

  constructor(random: () => number = Math.random) { this.random = random; }

  clear() {
    this.started = false;
    this.sides = [0, 0];
  }

  /** `car` is the road under the car, `distance` its place on the route, or null where nobody can stand beside the road. */
  step(car: Vector3, slide: Slide, distance: number | null, direction: 1 | -1, free: Probes["free"], still: boolean, elapsed: number): Pose {
    this.cut = false;
    if (!(elapsed > 0)) return this.pose;
    const dt = Math.min(elapsed, 0.1), { shot, eye } = this;
    eye.set(car.x, car.y + 1.2, car.z);
    this.seconds += dt;
    this.searched += dt;
    if (!this.started || (still && shot.kind === "roadside")) this.goAlong(slide, still);
    else if (!still) {
      const away = this.place.distanceTo(eye);
      if (shot.kind === "roadside") {
        this.hidden = away < 2.5 || free(eye, this.place) < 0.98 ? this.hidden + dt : 0;
        const behind = (this.place.x - car.x) * Math.sin(slide.way) + (this.place.z - car.z) * Math.cos(slide.way) < 0;
        const over = this.seconds >= SHORTEST && (away > PAST && (behind || away > 140));
        if (distance === null || this.hidden >= HIDDEN || over || this.seconds >= LONGEST) {
          if (this.hidden > 0 || this.random() < 0.5 || !this.stand(eye, slide, distance, direction, free)) this.goAlong(slide, false);
        }
      } else if (this.seconds >= this.lasts && !this.stand(eye, slide, distance, direction, free) && this.seconds >= LONGEST) this.goAlong(slide, false);
    }
    if (shot.kind === "roadside") this.pan(car, slide, dt); else this.follow(car, slide, still, dt);
    return this.pose;
  }

  private begin(kind: "roadside" | "tracking", side: number) {
    this.shot.kind = kind;
    this.shot.side = side;
    this.cut = this.started = true;
    this.seconds = this.hidden = 0;
  }

  private goAlong(slide: Slide, still: boolean) {
    // Never the same one twice.
    this.track = still ? 0 : (this.track + 1 + Math.floor(this.random() * (TRACKING.length - 1))) % TRACKING.length;
    this.trackSide = slide.side;
    this.lasts = SHORTEST + 0.5 + 3 * this.random();
    this.way.set(slide.way);
    this.lens.set(still ? LENS.calm : LENS.calm + 10 * slide.drift);
    this.begin("tracking", slide.side);
  }

  /** Looks for a place beside the road ahead. False when there is none now. */
  private stand(eye: Vector3, slide: Slide, distance: number | null, direction: 1 | -1, free: Probes["free"]) {
    if (distance === null || this.searched < SEARCHES) return false;
    this.searched = 0;
    // At speed farther away, or the car would be gone too soon.
    const ahead = Math.min(120, Math.max(30 + 30 * this.random(), slide.speed * (SHORTEST + 0.3) - PAST)), at = distance + ahead * direction;
    if (at < 0 || (distance < CLIMB_LENGTH && at > ROUTE_LENGTH)) return false;
    const { point, right } = routeFrame(at), first = this.random() < 0.5 ? 1 : -1, up = 1.8 + 2.2 * this.random();
    for (const side of [first, -first]) {
      if (this.sides[0] === side && this.sides[1] === side) continue;
      const aside = side * (ROAD_WIDTH / 2 + OUTSIDE + (at < CLIMB_LENGTH ? plazaExtra(at, side) : 0)), x = point.x + right.x * aside, z = point.z + right.z * aside;
      const place = this.place.set(x, (at < CLIMB_LENGTH ? climbSurfaceAt(at, x, z) : point.y) + up, z);
      if (free(eye, place) < 0.98) continue;
      this.sides = [this.sides[1], side];
      const toCar = place.distanceTo(eye);
      this.aim[0].set(eye.x); this.aim[1].set(eye.y - 0.5); this.aim[2].set(eye.z);
      this.aim[0].speed = Math.sin(slide.way) * slide.speed;
      this.aim[2].speed = Math.cos(slide.way) * slide.speed;
      this.aim[1].speed = slide.slope * slide.speed;
      this.lens.set(lensFor(toCar));
      this.begin("roadside", side);
      return true;
    }
    return false;
  }

  /** From a fixed place. The aim allows for its own lag, so that only a change of speed or way moves the car from the middle. */
  private pan(car: Vector3, slide: Slide, dt: number) {
    const { pose, aim: [x, y, z] } = this, stiff = 9, lead = 2 / stiff * slide.speed;
    pose.position.copy(this.place);
    pose.look.set(x.to(car.x + Math.sin(slide.way) * lead, stiff, dt), y.to(car.y + 0.7 + slide.slope * lead, stiff, dt), z.to(car.z + Math.cos(slide.way) * lead, stiff, dt));
    pose.roll = 0;
    pose.fov = Math.min(WIDE, Math.max(TELE, this.lens.to(lensFor(this.place.distanceTo(car)), 5, dt)));
  }

  private follow(car: Vector3, slide: Slide, still: boolean, dt: number) {
    const { pose } = this, { off, distance, height } = TRACKING[this.track], moves = still ? 0 : 4 * (this.seconds - 3);
    const way = this.way.to(this.way.value + wrapped(slide.way - this.way.value), 5, dt), round = this.trackSide * (off * (still ? 0.5 : 1) + moves) * DEGREE, yaw = way + Math.PI + round;
    pose.position.set(car.x + Math.sin(yaw) * distance, car.y + height - Math.cos(round) * distance * slide.slope, car.z + Math.cos(yaw) * distance);
    pose.look.set(car.x + Math.sin(way) * 0.4, car.y + 0.7, car.z + Math.cos(way) * 0.4);
    pose.roll = 0;
    pose.fov = still ? LENS.calm : Math.min(LENS.fast, this.lens.to(LENS.calm + (LENS.fast - LENS.calm) * slide.drift, 3, dt));
  }
}

/** The lens in which a car fills a third of a wide picture from this far. */
const lensFor = (distance: number) => Math.min(WIDE, Math.max(TELE, 2 * Math.atan(3.8 / Math.max(1, distance)) / DEGREE));
