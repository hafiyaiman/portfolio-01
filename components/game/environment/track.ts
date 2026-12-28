import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Vector3 } from "three";
import { ROUTE_POINTS, ROUTE_INFO } from "./gentingRoute.mjs";
import { driveLevel } from "./hotelDrive.ts";
import { levelSideRoads, outsideSideRoads } from "./sideRoads.ts";
import { SCREEN_AT } from "./papanSuhu.ts";

export { ROUTE_INFO };
export const roadCurve = new CatmullRomCurve3(ROUTE_POINTS.map(p => new Vector3(...p)), ROUTE_INFO.closed, "centripetal");
roadCurve.arcLengthDivisions = ROUTE_POINTS.length * 8;
export const ROAD_LENGTH = roadCurve.getLength();
/** Two lanes with wide paved shoulders, or three with narrow ones; everything beside the road derives from this width. */
export const ROAD_WIDTH = 12;
/** Width of the road in the source models: course.glb and what was exported with it. */
export const SOURCE_ROAD_WIDTH = 18;
export const LANE_WIDTH = 3.5;
/** Middle of the solid edge line, from the centreline. */
export const EDGE_LINE = LANE_WIDTH + 0.05;
export const RAIL_OFFSET = ROAD_WIDTH / 2 + 0.65;
/** Metres of a lane mark, and from one mark to the next. */
export const LANE_MARK = { length: 4.5, period: 12 };
/** Where the loop has three lanes, in metres along it: counted in videos of the drive up and down. Two lanes pass the hotel
 * at KM 17.7-17.9 and the link at KM 19.2-19.6, and the climb joins with two. */
export const THREE_LANES: readonly (readonly [from: number, to: number])[] = [[150, 4480], [4760, 5970], [6440, ROAD_LENGTH - 150]];
/** Width of each of the three, and metres over which the lines move when a lane begins or ends. */
export const NARROW_LANE = 3.4, LANE_TAPER = 60;
/** 0 where the loop has two lanes, 1 where it has three. */
export function thirdLaneAt(distance: number) {
  for (const [from, to] of THREE_LANES) if (distance > from && distance < to) {
    const t = Math.min(1, (distance - from) / LANE_TAPER, (to - distance) / LANE_TAPER);
    return t * t * (3 - 2 * t);
  }
  return 0;
}
/** Metres by which the loop's edge lines lie farther out than those of two lanes. */
export const edgeShift = (distance: number) => (1.5 * NARROW_LANE - LANE_WIDTH) * thirdLaneAt(distance);
export const ROAD_SEGMENTS = Math.ceil(ROAD_LENGTH / 1.5);
const ROUTE_SAMPLE_COUNT = ROUTE_POINTS.length - 1;

/** Worked out when first asked for. The menu loads this file too, and must not wait for scenery it never shows. */
function once<T>(make: () => T) {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}

function routeParameter(t: number) {
  return ROUTE_INFO.closed ? ((t % 1) + 1) % 1 : Math.max(0, Math.min(1, t));
}

function baseRoadPoint(t: number) {
  const clamped = routeParameter(t);
  const point = roadCurve.getPointAt(clamped);
  // Average nearby samples to remove small GPX elevation spikes from the road mesh.
  const elevationSamples = [-0.002, -0.001, 0, 0.001, 0.002].map(offset =>
    roadCurve.getPointAt(routeParameter(clamped + offset)).y,
  );
  point.y = elevationSamples.reduce((sum, value) => sum + value, 0) / elevationSamples.length;
  return point;
}

const sourceCount = Math.ceil(ROAD_LENGTH / 6);
const sourceSamples = Array.from({ length: sourceCount + 1 }, (_, i) => baseRoadPoint(i / sourceCount));
const sourceBins = new Map<string, number[]>();
sourceSamples.forEach((p, i) => {
  const key = `${Math.floor(p.x / 32)}:${Math.floor(p.z / 32)}`;
  if (!sourceBins.has(key)) sourceBins.set(key, []);
  sourceBins.get(key)!.push(i);
});

export function roadSurfaceHeightAt(px: number, pz: number) {
  const bx = Math.floor(px / 32), bz = Math.floor(pz / 32);
  let sum = 0, weights = 0;
  // Repeated GPX traversals of the same pavement share one elevation field.
  // This preserves the alignment without stacking a second deck above it.
  for (let x = bx - 1; x <= bx + 1; x++) for (let z = bz - 1; z <= bz + 1; z++) {
    for (const i of sourceBins.get(`${x}:${z}`) ?? []) {
      const p = sourceSamples[i];
      const d = (p.x - px) ** 2 + (p.z - pz) ** 2;
      // Broader elevation smoothing keeps the widened hairpin shoulders driveable.
      const weight = Math.exp(-d / 260);
      sum += p.y * weight; weights += weight;
    }
  }
  return levelSideRoads(px, pz, sum / weights, fromSource);
}

function roadPoint(t: number) {
  const point = baseRoadPoint(t);
  point.y = roadSurfaceHeightAt(point.x, point.z);
  return point;
}

export function roadFrame(t: number) {
  const clamped = Math.max(0, Math.min(1, t));
  const point = roadPoint(clamped);
  const before = roadPoint(routeParameter(clamped - 0.00005));
  const after = roadPoint(routeParameter(clamped + 0.00005));
  const tangent = after.sub(before).normalize();
  const right = new Vector3(tangent.z, 0, -tangent.x).normalize();
  return { point, tangent, right };
}

export function nearestRoadFrame(position: Vector3) {
  let closestIndex = 0;
  let closestDistance = Infinity;
  for (let i = 0; i < ROUTE_POINTS.length; i++) {
    const point = ROUTE_POINTS[i];
    const distance = (point[0] - position.x) ** 2 + (point[2] - position.z) ** 2;
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = i;
    }
  }
  return roadFrame(closestIndex / ROUTE_SAMPLE_COUNT);
}

type LoopPlace = { distance: number; away: number };

type Line = { x: Float64Array; z: Float64Array };
const flatLine = (points: Vector3[]): Line => ({ x: Float64Array.from(points, p => p.x), z: Float64Array.from(points, p => p.z) });
const sourceLine = flatLine(sourceSamples);

function nearestOn({ x: xs, z: zs }: Line, from: number, to: number, x: number, z: number): LoopPlace {
  let at = 0, best = Infinity;
  for (let i = Math.max(0, from), last = Math.min(xs.length - 1, to); i < last; i++) {
    const dx = xs[i + 1] - xs[i], dz = zs[i + 1] - zs[i], px = x - xs[i], pz = z - zs[i];
    const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz || 1)));
    const found = (px - t * dx) ** 2 + (pz - t * dz) ** 2;
    if (found < best) { best = found; at = i + t; }
  }
  return { distance: at / (xs.length - 1) * ROAD_LENGTH, away: Math.sqrt(best) };
}

/** Segments of the source line that can lie within 26 m of a position. */
function* segmentsNear(x: number, z: number) {
  const bx = Math.floor(x / 32), bz = Math.floor(z / 32);
  for (let i = bx - 1; i <= bx + 1; i++) for (let j = bz - 1; j <= bz + 1; j++) yield* sourceBins.get(`${i}:${j}`) ?? [];
}

/** Metres to the loop's middle, good to a hand's breadth. It works before the finer frames are there, which take their heights from it. */
function fromSource(x: number, z: number) {
  let best = Infinity;
  for (const at of segmentsNear(x, z)) best = Math.min(best, nearestOn(sourceLine, at - 1, at + 1, x, z).away);
  return best > 26 ? nearestOn(sourceLine, 0, sourceSamples.length, x, z).away : best;
}

/** Near the road the chords between the source samples cut its bends short, so the finer frames decide. */
function onFrames(place: LoopPlace, x: number, z: number) {
  const at = Math.floor(place.distance / ROAD_LENGTH * ROAD_SEGMENTS);
  const fine = nearestOn(centreLine, at - 6, at + 7, x, z);
  // The lap ends where it starts.
  for (const [from, to] of [[at - 6 + ROAD_SEGMENTS, ROAD_SEGMENTS], [0, at + 7 - ROAD_SEGMENTS]]) {
    const other = nearestOn(centreLine, from, to, x, z);
    if (other.away < fine.away) Object.assign(fine, other);
  }
  return fine;
}

/** Nearest place on the loop, by horizontal distance. */
export function nearestLoopPoint(x: number, z: number): LoopPlace {
  let place: LoopPlace = { distance: 0, away: Infinity };
  for (const at of segmentsNear(x, z)) {
    const found = nearestOn(sourceLine, at - 1, at + 1, x, z);
    if (found.away < place.away) place = found;
  }
  if (place.away > 26) place = nearestOn(sourceLine, 0, sourceSamples.length, x, z);
  return place.away < 40 ? onFrames(place, x, z) : place;
}

/** Every pass of the loop within `reach` (at most 26 m) of a position: one entry per leg, nearest first. */
export function loopLegs(x: number, z: number, reach: number): LoopPlace[] {
  const found: LoopPlace[] = [];
  const between = (a: number, b: number) => Math.min(Math.abs(a - b), ROAD_LENGTH - Math.abs(a - b));
  for (const at of segmentsNear(x, z)) {
    const place = nearestOn(sourceLine, at - 1, at + 1, x, z);
    if (place.away > reach) continue;
    const same = found.find(leg => between(leg.distance, place.distance) < 40);
    if (!same) found.push(place);
    else if (place.away < same.away) Object.assign(same, place);
  }
  return found.map(place => onFrames(place, x, z)).sort((a, b) => a.away - b.away)
    .filter((leg, i, legs) => legs.findIndex(other => between(other.distance, leg.distance) < 20) === i);
}

/** Metres to the loop's centreline. The side roads and the car park count as a road 12 m wide, like the lay-bys of the climb. */
export const loopClearance = (x: number, z: number) => Math.min(nearestLoopPoint(x, z).away, ROAD_WIDTH / 2 + outsideSideRoads(x, z));

/** Foot of the screen's middle, the way to its right as seen from the cars, and the way it looks. */
export function papanSuhuPlace() {
  const { x, z, facing } = SCREEN_AT, front = new Vector3(Math.sin(facing), 0, -Math.cos(facing));
  return { origin: new Vector3(x, driveLevel(x, z), z), front, across: new Vector3(front.z, 0, -front.x) };
}

type JunctionPad = {
  index: number;
  point: Vector3;
  yaw: number;
  radius: number;
};

function buildJunctionPads() {
  const samples = sourceSamples;
  const pads: JunctionPad[] = [];
  for (let i = 0; i < samples.length; i++) {
    for (let j = i + 20; j < samples.length; j++) {
      if (ROUTE_INFO.closed && samples.length - (j - i) < 20) continue;
      const a = samples[i], b = samples[j];
      if (Math.hypot(a.x - b.x, a.z - b.z) > 8 || Math.abs(a.y - b.y) > 8) continue;
      const ad = samples[Math.min(i + 1, samples.length - 1)].clone().sub(samples[Math.max(i - 1, 0)]).normalize();
      const bd = samples[Math.min(j + 1, samples.length - 1)].clone().sub(samples[Math.max(j - 1, 0)]).normalize();
      if (Math.abs(ad.dot(bd)) > 0.8) continue;
      const point = a.clone().add(b).multiplyScalar(0.5);
      const existing = pads.find(pad => Math.hypot(pad.point.x - point.x, pad.point.z - point.z) < 35);
      if (existing) {
        const distance = Math.hypot(existing.point.x - point.x, existing.point.z - point.z);
        existing.radius = Math.min(30, Math.max(existing.radius, distance + 8));
      } else {
        pads.push({ index: i, point, radius: 18, yaw: 0 });
      }
    }
  }
  return pads;
}

const junctionPads = once(buildJunctionPads);
const frames = Array.from({ length: ROAD_SEGMENTS + 1 }, (_, i) => roadFrame(i / ROAD_SEGMENTS));
const centreLine = flatLine(frames.map(frame => frame.point));
/** The loop as its pavement is built: one frame every 1.5 m, the last one closing the lap. */
export const loopFrames: readonly { point: Vector3; tangent: Vector3; right: Vector3 }[] = frames;

// Offsetting a GPX curve does not produce the boundary of its overlapping
// pavement. Clip roadside infrastructure against the complete road corridor.
const boundaryBins = new Map<string, number[]>();
frames.slice(0, -1).forEach(({ point: a }, i) => {
  const b = frames[i + 1].point;
  for (let x = Math.floor(Math.min(a.x, b.x) / 32); x <= Math.floor(Math.max(a.x, b.x) / 32); x++) {
    for (let z = Math.floor(Math.min(a.z, b.z) / 32); z <= Math.floor(Math.max(a.z, b.z) / 32); z++) {
      const key = `${x}:${z}`;
      if (!boundaryBins.has(key)) boundaryBins.set(key, []);
      boundaryBins.get(key)!.push(i);
    }
  }
});

function insideRoadCorridor(p: { x: number; z: number }, radius: number) {
  const bx = Math.floor(p.x / 32), bz = Math.floor(p.z / 32);
  for (let x = bx - 1; x <= bx + 1; x++) for (let z = bz - 1; z <= bz + 1; z++) {
    for (const i of boundaryBins.get(`${x}:${z}`) ?? []) {
      const a = frames[i].point, b = frames[i + 1].point;
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      if ((p.x - a.x - t * dx) ** 2 + (p.z - a.z - t * dz) ** 2 < radius ** 2) return true;
    }
  }
  return false;
}

/** Whether a place keeps this far from the centreline of the loop alone. */
export const isBesideLoop = (p: { x: number; z: number }, clearance: number) => !insideRoadCorridor(p, clearance);

/** Whether a place keeps this far from the centreline of the loop and the side roads. */
export const isRoadsidePosition = (p: { x: number; z: number }, clearance = ROAD_WIDTH / 2 + 0.45) => isBesideLoop(p, clearance) && ROAD_WIDTH / 2 + outsideSideRoads(p.x, p.z) >= clearance;

/** Whether each piece of the road has an edge of its own, on the left (-1) and on the right (1). */
const roadsideSegments = once(() => new Map([-1, 1].map(side => [side, frames.slice(0, -1).map((frame, i) => {
    for (const offset of [ROAD_WIDTH / 2 - 0.225, ROAD_WIDTH / 2, RAIL_OFFSET]) {
      const a = frame.point.clone().addScaledVector(frame.right, side * offset);
      const b = frames[i + 1].point.clone().addScaledVector(frames[i + 1].right, side * offset);
      const steps = Math.max(2, Math.ceil(a.distanceTo(b) / 0.25));
      for (let j = 0; j <= steps; j++) {
        const p = a.clone().lerp(b, j / steps);
        if (insideRoadCorridor(p, offset - 0.1)) return false;
      }
    }
    return true;
  })] as const)));
// Start on a gentle, verified stretch on the surveyed road where all wheels settle together.
export const SPAWN_DISTANCE = 250;
export const SPAWN = roadFrame(SPAWN_DISTANCE / ROAD_LENGTH).point;
const spawnTangent = roadFrame(SPAWN_DISTANCE / ROAD_LENGTH).tangent;
export const SPAWN_YAW = Math.atan2(spawnTangent.x, spawnTangent.z);

function stripGeometry(vertices: number[], indices: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createRoadStrip(width: number, offset = 0, height = 0, clipRoadside = false) {
  const positions: number[] = [], indices: number[] = [];
  const columns = Math.max(1, Math.ceil(width / 2));
  frames.forEach(({ point, right }, i) => {
    for (let j = 0; j <= columns; j++) {
      const vertex = point.clone().addScaledVector(right, offset - width / 2 + width * j / columns);
      positions.push(vertex.x, roadSurfaceHeightAt(vertex.x, vertex.z) + height, vertex.z);
    }
    if (i < ROAD_SEGMENTS && (!clipRoadside || roadsideSegments().get(Math.sign(offset))![i])) for (let j = 0; j < columns; j++) {
      const a = i * (columns + 1) + j, b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  // Very tight imported bends can reverse the inner offset edge. Keep all
  // pavement triangles upward-facing for both rendering and suspension rays.
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const normalY = (positions[b + 2] - positions[a + 2]) * (positions[c] - positions[a])
      - (positions[b] - positions[a]) * (positions[c + 2] - positions[a + 2]);
    if (normalY < 0) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return stripGeometry(positions, indices);
}

/** Continuous roadside walls replace thousands of individual barrier colliders. */
export function createBarrier(side: number) {
  const positions: number[] = [], indices: number[] = [];
  frames.forEach(({ point, right }, i) => {
    const p = point.clone().addScaledVector(right, side * (RAIL_OFFSET));
    p.y = roadSurfaceHeightAt(p.x, p.z);
    positions.push(p.x, p.y, p.z, p.x, p.y + 0.8, p.z);
    if (i < ROAD_SEGMENTS && roadsideSegments().get(side)![i] && !junctionPads().some(junction =>
      Math.hypot(p.x - junction.point.x, p.z - junction.point.z) < junction.radius + 8)) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  });
  return stripGeometry(positions, indices);
}

/** Visual W-beam corrugated guardrail (separate from physics barrier). */
export function createWBeamGuardrail(side: number) {
  const positions: number[] = [], indices: number[] = [];
  // 5-point cross-section per frame: bottom-lip, lower-ridge, valley, upper-ridge, top-lip
  frames.forEach(({ point, right }, i) => {
    const base = point.clone().addScaledVector(right, side * (RAIL_OFFSET));
    const outward = side * 0.05;
    const y = roadSurfaceHeightAt(base.x, base.z);
    const pts = [
      base.clone(),
      base.clone().addScaledVector(right, outward),
      base.clone(),
      base.clone().addScaledVector(right, outward),
      base.clone(),
    ];
    const ys = [y + 0.40, y + 0.50, y + 0.60, y + 0.70, y + 0.80];
    pts.forEach((p, j) => positions.push(p.x, ys[j], p.z));
    if (i < ROAD_SEGMENTS && roadsideSegments().get(side)![i] && !junctionPads().some(junction =>
      Math.hypot(base.x - junction.point.x, base.z - junction.point.z) < junction.radius + 8)) {
      for (let j = 0; j < 4; j++) {
        const a = i * 5 + j, b = a + 5;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  });
  return stripGeometry(positions, indices);
}

/** Positions for guardrail posts, every ~4.5m on both sides, avoiding junctions. */
export const guardRailPostPositions = once(() => Array.from({ length: Math.ceil(ROAD_LENGTH / 4.5) }, (_, i) => {
  const t = (i * 4.5) / ROAD_LENGTH;
  const { point, right } = roadFrame(t);
  const side = i % 2 === 0 ? 1 : -1;
  const p = point.clone().addScaledVector(right, side * (RAIL_OFFSET));
  const segment = Math.min(ROAD_SEGMENTS - 1, Math.floor(t * ROAD_SEGMENTS));
  if (!roadsideSegments().get(side)![segment] || insideRoadCorridor(p, ROAD_WIDTH / 2 + 0.45)) return null;
  if (junctionPads().some(junction =>
    Math.hypot(p.x - junction.point.x, p.z - junction.point.z) < junction.radius + 8)) return null;
  const y = roadSurfaceHeightAt(p.x, p.z);
  if (!isFinite(y)) return null;
  p.y = y;
  return { position: p, side };
}).filter(Boolean) as { position: Vector3; side: number }[]);

/** Cat-eye reflectors every 18m on road edge — both sides. */
export const catEyePositions = once(() => Array.from({ length: Math.ceil(ROAD_LENGTH / 18) * 2 }, (_, i) => {
  const idx = Math.floor(i / 2);
  const side = i % 2 === 0 ? 1 : -1;
  const t = (idx * 18) / ROAD_LENGTH;
  const { point, right } = roadFrame(t);
  const p = point.clone().addScaledVector(right, side * (ROAD_WIDTH / 2 - 0.45));
  p.y = roadSurfaceHeightAt(p.x, p.z) + 0.015;
  return { position: p };
}));

/** Solid white line at the outer edge of a lane, 0.15 m wide. */
export function createShoulderLine(side: number) {
  return createRoadStrip(0.15, side * EDGE_LINE, 0.014, true);
}

/** The single dashed white line between the two lanes. */
export function createLaneLine() {
  const line = createRoadStrip(0.15, 0, 0.02), index = line.index!.array, step = ROAD_LENGTH / ROAD_SEGMENTS;
  line.setIndex(Array.from(index).filter((_, i) => (Math.floor(i / 6) + 0.5) * step % LANE_MARK.period < LANE_MARK.length));
  return line;
}

/** Yellow transverse rumble strips at the approach to the sharpest hairpin bends. */
export function createYellowRumbleStrips() {
  const eps = 2 / ROAD_SEGMENTS;
  const scores = Array.from({ length: ROAD_SEGMENTS }, (_, i) => {
    const t = i / ROAD_SEGMENTS;
    const tA = roadFrame(Math.max(0, t - eps)).tangent;
    const tB = roadFrame(Math.min(1, t + eps)).tangent;
    return { t, curvature: 1 - tA.dot(tB) };
  }).sort((a, b) => b.curvature - a.curvature);

  const peaks: number[] = [];
  for (const { t } of scores) {
    if (peaks.every(p => Math.abs(t - p) * ROAD_LENGTH > 60)) peaks.push(t);
    if (peaks.length >= 8) break;
  }

  const positions: number[] = [], indices: number[] = [];
  for (const t of peaks) {
    const approachT = Math.max(0, t - 30 / ROAD_LENGTH);
    for (let bar = 0; bar < 7; bar++) {
      const barT = routeParameter(approachT + (bar * 0.9) / ROAD_LENGTH);
      const { point, right, tangent } = roadFrame(barT);
      // Use tangent directly — avoids zero-length vector near route end
      const fwd = tangent.clone();
      const halfW = EDGE_LINE + edgeShift(barT * ROAD_LENGTH) - 0.15;
      const base = positions.length / 3;
      for (const s of [-halfW, halfW]) {
        const near = point.clone().addScaledVector(right, s);
        const far = near.clone().addScaledVector(fwd, 0.4);
        [near, far].forEach(p => positions.push(p.x, roadSurfaceHeightAt(p.x, p.z) + 0.025, p.z));
      }
      // left-near=base, left-far=base+1, right-near=base+2, right-far=base+3
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  return stripGeometry(positions, indices);
}

/** Bevelled concrete curb strip along the road edge. */
export function createRoadCurb(side: number) {
  const positions: number[] = [], indices: number[] = [];
  frames.forEach(({ point, right }, i) => {
    const inner = point.clone().addScaledVector(right, side * ROAD_WIDTH / 2);
    const outer = point.clone().addScaledVector(right, side * (ROAD_WIDTH / 2 + 0.35));
    const iy = roadSurfaceHeightAt(inner.x, inner.z);
    positions.push(
      inner.x, iy,        inner.z,
      inner.x, iy + 0.10, inner.z,
      outer.x, iy + 0.10, outer.z,
      outer.x, roadSurfaceHeightAt(outer.x, outer.z), outer.z,
    );
    if (i < ROAD_SEGMENTS && roadsideSegments().get(side)![i]) for (let j = 0; j < 3; j++) {
      const a = i * 4 + j, b = a + 4;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  return stripGeometry(positions, indices);
}

const terrainRoad = frames.filter((_, i) => i % 4 === 0).map(frame => frame.point);
terrainRoad.push(frames[frames.length - 1].point);
const roadBins = new Map<string, number[]>();
const BIN_SIZE = 64;
for (let i = 0; i < terrainRoad.length - 1; i++) {
  const a = terrainRoad[i], b = terrainRoad[i + 1];
  for (let x = Math.floor(Math.min(a.x, b.x) / BIN_SIZE); x <= Math.floor(Math.max(a.x, b.x) / BIN_SIZE); x++) {
    for (let z = Math.floor(Math.min(a.z, b.z) / BIN_SIZE); z <= Math.floor(Math.max(a.z, b.z) / BIN_SIZE); z++) {
      const key = `${x}:${z}`;
      if (!roadBins.has(key)) roadBins.set(key, []);
      roadBins.get(key)!.push(i);
    }
  }
}

type GroundSample = { height: number; distance: number };
const groundSamples = new Map<string, GroundSample>();

/** An interpolated mountain, with a narrow shelf cut at the actual road elevation. */
function sampleMountain(x: number, z: number): GroundSample {
  const key = `${x}:${z}`;
  const cached = groundSamples.get(key);
  if (cached) return cached;
  const candidates = new Set<number>();
  for (let radius = 3; candidates.size === 0; radius *= 2) {
    const bx = Math.floor(x / BIN_SIZE), bz = Math.floor(z / BIN_SIZE);
    for (let ix = bx - radius; ix <= bx + radius; ix++) {
      for (let iz = bz - radius; iz <= bz + radius; iz++) {
        for (const i of roadBins.get(`${ix}:${iz}`) ?? []) candidates.add(i);
      }
    }
  }
  let distanceSquared = Infinity, roadY = 0, total = 0, weightSum = 0;
  for (const i of candidates) {
    const a = terrainRoad[i], b = terrainRoad[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    const px = a.x + dx * t, pz = a.z + dz * t;
    const y = a.y + (b.y - a.y) * t;
    const d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < distanceSquared) { distanceSquared = d; roadY = y; }
    const weight = 1 / (900 + d) ** 1.5;
    total += (y + (x - px) * 0.38 + (z - pz) * 0.08) * weight;
    weightSum += weight;
  }
  const distance = Math.sqrt(distanceSquared);
  const blend = Math.max(0, Math.min(1, (distance - 14) / 40));
  const smooth = blend * blend * (3 - 2 * blend);
  const ridge = Math.sin(x / 95) * Math.cos(z / 145) * 8;
  const pavementBlend = Math.max(0, Math.min(1, (distance - 18) / 6));
  const shelfHeight = distance < 24 ? roadSurfaceHeightAt(x, z) * (1 - pavementBlend) + roadY * pavementBlend : roadY;
  const height = (shelfHeight - 0.65) * (1 - smooth) + (total / weightSum + ridge) * smooth;
  const result = { height, distance };
  groundSamples.set(key, result);
  return result;
}

type TerrainCell = { x: number; z: number; size: number; boundary: number[]; center: number };
type TerrainMesh = { positions: number[]; indices: number[]; cells: Map<string, TerrainCell> };
let mountainMesh: TerrainMesh | undefined;

function buildMountainMesh(): TerrainMesh {
  if (mountainMesh) return mountainMesh;
  const cells = new Map<string, TerrainCell>();
  const corners = new Map<string, number>();
  const positions: number[] = [], indices: number[] = [];
  const vertex = (x: number, z: number) => {
    const key = `${x}:${z}`;
    let id = corners.get(key);
    if (id === undefined) {
      id = positions.length / 3;
      positions.push(x, sampleMountain(x, z).height, z);
      corners.set(key, id);
    }
    return id;
  };
  const subdivide = (x: number, z: number, size: number) => {
    const distance = sampleMountain(x + size / 2, z + size / 2).distance - size * Math.SQRT1_2;
    const target = distance < 22 ? 4 : distance < 75 ? 8 : distance < 180 ? 16 : distance < 300 ? 32 : 64;
    if (size > target) {
      for (const dx of [0, size / 2]) for (const dz of [0, size / 2]) subdivide(x + dx, z + dz, size / 2);
    } else {
      cells.set(`${x}:${z}:${size}`, { x, z, size, boundary: [], center: vertex(x + size / 2, z + size / 2) });
      vertex(x, z); vertex(x + size, z); vertex(x, z + size); vertex(x + size, z + size);
    }
  };
  const xs = terrainRoad.map(p => p.x), zs = terrainRoad.map(p => p.z);
  for (let x = Math.floor((Math.min(...xs) - 400) / 64) * 64; x < Math.max(...xs) + 400; x += 64) {
    for (let z = Math.floor((Math.min(...zs) - 400) / 64) * 64; z < Math.max(...zs) + 400; z += 64) subdivide(x, z, 64);
  }
  // Include fine-neighbour vertices on every coarse edge so there are no terrain cracks.
  for (const cell of cells.values()) {
    const { x, z, size, center } = cell;
    for (let offset = 0; offset < size; offset += 2) {
      const id = corners.get(`${x}:${z + offset}`); if (id !== undefined) cell.boundary.push(id);
    }
    for (let offset = 0; offset < size; offset += 2) {
      const id = corners.get(`${x + offset}:${z + size}`); if (id !== undefined) cell.boundary.push(id);
    }
    for (let offset = 0; offset < size; offset += 2) {
      const id = corners.get(`${x + size}:${z + size - offset}`); if (id !== undefined) cell.boundary.push(id);
    }
    for (let offset = 0; offset < size; offset += 2) {
      const id = corners.get(`${x + size - offset}:${z}`); if (id !== undefined) cell.boundary.push(id);
    }
    cell.boundary.forEach((id, i) => indices.push(center, id, cell.boundary[(i + 1) % cell.boundary.length]));
  }
  mountainMesh = { positions, indices, cells };
  groundSamples.clear();
  return mountainMesh;
}

/** Sample the rendered triangles, including the transition between fine and coarse cells. */
export function terrainHeightAt(x: number, z: number) {
  const { cells, positions } = buildMountainMesh();
  for (const size of [4, 8, 16, 32, 64]) {
    const cell = cells.get(`${Math.floor(x / size) * size}:${Math.floor(z / size) * size}:${size}`);
    if (!cell) continue;
    const a = cell.center * 3;
    for (let i = 0; i < cell.boundary.length; i++) {
      const b = cell.boundary[i] * 3, c = cell.boundary[(i + 1) % cell.boundary.length] * 3;
      const ax = positions[a], az = positions[a + 2], bx = positions[b], bz = positions[b + 2], cx = positions[c], cz = positions[c + 2];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return positions[a + 1] * u + positions[b + 1] * v + positions[c + 1] * (1 - u - v);
    }
  }
  return sampleMountain(x, z).height;
}

export function createTerrain() {
  const { positions, indices } = buildMountainMesh();
  const geometry = stripGeometry(positions, indices);
  const colors: number[] = [];
  const normals = geometry.getAttribute("normal");
  for (let i = 0; i < positions.length / 3; i++) {
    const variation = 0.025 * Math.sin(positions[i * 3] / 12) * Math.cos(positions[i * 3 + 2] / 18);
    const rocky = Math.max(0, 0.85 - normals.getY(i));
    colors.push(0.18 + variation + rocky * 0.28, 0.28 + variation + rocky * 0.12, 0.11 + variation + rocky * 0.3);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** A three-metre verge joins the shoulder directly to the mountain shelf. */
export function createRoadVerge() {
  const positions: number[] = [], indices: number[] = [];
  for (const side of [-1, 1]) {
    const start = positions.length / 3;
    frames.forEach(({ point, right }, i) => {
      for (const offset of [ROAD_WIDTH / 2 + 1, ROAD_WIDTH / 2 + 2.5, ROAD_WIDTH / 2 + 4]) {
        const edge = point.clone().addScaledVector(right, side * offset);
        const y = offset === ROAD_WIDTH / 2 + 1 ? roadSurfaceHeightAt(edge.x, edge.z) - 0.08 : terrainHeightAt(edge.x, edge.z) + 0.015;
        positions.push(edge.x, y, edge.z);
      }
      if (i < ROAD_SEGMENTS) for (let j = 0; j < 2; j++) {
        const a = start + i * 3 + j;
        indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    });
  }
  return stripGeometry(positions, indices);
}
