import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH, climbClearance, climbFrame, climbLegs, climbSurfaceAt, outsideClimb, TURNAROUND } from '../../components/game/environment/climb.ts';
import { bandAt, downAt, dropAt, hasWall, laybyAt, LAYBYS, lowerWallAt, MEDIAN, MEDIAN_HALF, medianAt, PLAZA_REACH, SPLIT, splitAt, TOLL, TWO_WALLS, WALL } from '../../components/game/environment/toll.ts';
import { DRIVE_HALF, DRIVE_LENGTH, driveFrame, outsideLane, outsideYard } from '../../components/game/environment/hotelDrive.ts';
import { halfAt, inTunnel, outsideResort, resortFrame, resortPlaces, ROAD_NAMES, roadLength, TUNNELS } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { edgeShift, loopClearance, NARROW_LANE, nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadFrame, roadSurfaceHeightAt, THREE_LANES, thirdLaneAt } from '../../components/game/environment/track.ts';
import { buildRoads, LEDGE, outline, RAIL, railPosts } from './road.mjs';

// Level ground close below the road, so that only the road itself is under test.
const roads = buildRoads({ heightAt: () => -1e4 }), HALF = ROAD_WIDTH / 2, start = climbFrame(0).point;
/** From the middle of the climb or the loop. */
const fromMiddle = (x, z) => Math.min(climbClearance(x, z), nearestLoopPoint(x, z).away);
const away = (x, z) => Math.min(climbClearance(x, z), loopClearance(x, z)), inCircle = (x, z) => Math.hypot(x - start.x, z - start.z);
const point = (mesh, i) => Array.from(mesh.positions.subarray(i * 3, i * 3 + 3));

/** Whether a place lies on the drive to the hotel or a small road of the resort, where the loop does not claim it. */
const onDrive = (x, z) => nearestLoopPoint(x, z).away > HALF - 0.5 && Math.min(outsideLane(x, z), outsideYard(x, z)) < 0;
const onResort = (x, z) => nearestLoopPoint(x, z).away > HALF - 0.5 && outsideResort(x, z) < 0;

/** Pieces of a mesh that hang together: their vertex numbers. */
function pieces(mesh) {
  const parent = Array.from({ length: mesh.positions.length / 3 }, (_, i) => i), find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < mesh.indices.length; i += 3) for (const k of [1, 2]) parent[find(mesh.indices[i + k])] = find(mesh.indices[i]);
  const groups = new Map();
  for (const i of new Set(mesh.indices)) { const root = find(i); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(i); }
  return [...groups.values()];
}

test('the road is 12 m wide on both roads', () => {
  assert.equal(ROAD_WIDTH, 12);
  assert.ok(Math.abs(RAIL - 6.65) < 1e-9);
  for (let i = 0; i < roads.Pavement.positions.length / 3; i++) { const [x, , z] = point(roads.Pavement, i); assert.ok(away(x, z) < HALF + 1.6 || inCircle(x, z) < TURNAROUND + 0.01, `${x}, ${z}`); }
});

/** Place of a point where the two ways lie apart: distance and metres across; undefined elsewhere. */
function onSplit(x, z) {
  const [leg] = climbLegs(x, z, 64);
  if (!leg || !splitAt(leg.distance) || nearestLoopPoint(x, z).away < leg.away) return undefined;
  const { point, right } = climbFrame(leg.distance);
  return { d: leg.distance, across: (x - point.x) * right.x + (z - point.z) * right.z };
}

test('4.5 m marks every 12 m run between the two lanes of each way, down the middle where both share one road, and in two rows where the loop has three lanes', () => {
  const every = pieces(roads.Center).map(ids => {
    const p = ids.sort((a, b) => a - b).map(i => point(roads.Center, i)), mean = axis => p.reduce((sum, q) => sum + q[axis], 0) / p.length;
    const x = mean(0), z = mean(2), loop = nearestLoopPoint(x, z), rows = Array.from({ length: p.length / 2 }, (_, i) => [0, 2].map(axis => (p[2 * i][axis] + p[2 * i + 1][axis]) / 2));
    const length = rows.slice(1).reduce((sum, [px, pz], i) => sum + Math.hypot(px - rows[i][0], pz - rows[i][1]), 0);
    return { x, z, length, off: fromMiddle(x, z), loop };
  });
  const drive = every.filter(({ x, z }) => onDrive(x, z));
  for (const name of ROAD_NAMES) {
    const own = every.filter(({ x, z }) => onResort(x, z) && resortPlaces(x, z).some(p => p.name === name && p.away < 0.3)), wanted = Array.from({ length: Math.floor(roadLength(name)) }, (_, s) => resortFrame(name, s))
      .filter(({ x, z }, s) => !inTunnel(name, s) && nearestLoopPoint(x, z).away > HALF + 1 && outsideYard(x, z) > 1 && resortPlaces(x, z).every(p => p.name === name || p.away > halfAt(p.name, p.s) + 1)).length / 12;
    assert.ok(Math.abs(own.length - wanted) < 3 && own.every(({ length, x, z }) => length > 4 || Object.values(TUNNELS[name] ?? []).some(end => { const f = resortFrame(name, end); return Math.hypot(f.x - x, f.z - z) < 4; })), `${own.length} marks on ${name}, not ${wanted}`);
  }
  let ramp = 0;
  for (let s = 0; s < DRIVE_LENGTH; s++) { const { x, z } = driveFrame(s); if (nearestLoopPoint(x, z).away > HALF + 1 && outsideYard(x, z) > 1) ramp++; }
  assert.ok(Math.abs(drive.length - ramp / 12) < 1.5 && drive.every(({ x, z, length }) => outsideLane(x, z) < -DRIVE_HALF + 0.3 && length > 4), `${drive.length} marks on the drive, ${ramp} m`);
  // Metres left of the loop's middle; the climb's own marks run down its middle.
  const beside = ({ x, z, loop }) => { const { point, right } = roadFrame(loop.distance / ROAD_LENGTH); return (x - point.x) * right.x + (z - point.z) * right.z; };
  const undivided = every.filter(({ x, z }) => !onSplit(x, z) && !onDrive(x, z) && !onResort(x, z)), onRight = mark => mark.loop.away < 3 && thirdLaneAt(mark.loop.distance) > 0.8 && beside(mark) < 0;
  const marks = undivided.filter(mark => !onRight(mark)), third = undivided.filter(onRight), split = every.filter(({ x, z }) => onSplit(x, z)).map(mark => ({ ...mark, ...onSplit(mark.x, mark.z) }));
  const middle = d => { const { point, right } = climbFrame(d); return point.addScaledVector(right, downAt(d)); };
  let longer = 0;
  for (let d = WALL.from; d < WALL.to; d += 2) longer += middle(d).setY(0).distanceTo(middle(d + 2).setY(0)) - 2;
  for (const [way, line, least] of [['down', downAt, -longer], ['up', () => SPLIT, PLAZA_REACH.to - PLAZA_REACH.from]]) {
    const own = split.filter(({ across }) => way === 'up' ? across > 0 : across < 0), wanted = (WALL.to - WALL.from - least) / 12;
    assert.ok(Math.abs(own.length - wanted) < 6, `${own.length} marks on the way ${way}, not ${wanted}`);
    for (const { d, across, length } of own) assert.ok(Math.abs(across - line(d)) < 0.15 && length > 3 && length < 6, `${way} at ${d}: ${across} m aside, ${length} m long`);
  }
  const wanted = (CLIMB_LENGTH - WALL.to + ROAD_LENGTH) / 12;
  assert.ok(Math.abs(marks.length - wanted) < 6, `${marks.length} marks`);
  const three = THREE_LANES.reduce((sum, [from, to]) => sum + to - from - 80, 0) / 12;
  assert.ok(Math.abs(third.length - three) < 9, `${third.length} marks in the second row, not ${three}`);
  // The loop's distance runs a little fast in its tightest bends, and a row beside the middle is shorter inside a bend and longer outside.
  assert.ok(marks.filter(({ length, loop }) => length < 4.1 && !thirdLaneAt(loop.distance)).length < 12);
  for (const mark of [...marks, ...third]) {
    const { length, off, x, z, loop } = mark, wide = loop.away < 3 ? NARROW_LANE / 2 * thirdLaneAt(loop.distance) : 0;
    assert.ok(Math.abs(off - wide) < 0.6 && length > (wide ? 2.8 : 3.5) && length < (wide ? 6 : 4.6), `${length} m long, ${off} m beside the middle at ${x}, ${z}`);
  }
  // Inside the sharpest corner a row beside the middle covers half the distance.
  // From the end of the wall into the loop each mark follows the last at the same distance.
  let gaps = 0, open = 0; const broken = [];
  marks.slice(1).forEach((mark, i) => {
    const gap = Math.hypot(mark.x - marks[i].x, mark.z - marks[i].z);
    if (gap > 1000) open++; else if (thirdLaneAt(mark.loop.distance) ? gap < 5.8 || gap > 15.5 : gap < 8.5 || gap > 12.1) { gaps++; broken.push(`${gap.toFixed(1)} m at ${mark.loop.distance.toFixed(0)}`); }
  });
  assert.ok(open <= 1, 'the line stops once, for the divided road');
  assert.equal(gaps, 0, `breaks in the rhythm: ${broken}`);
  for (let i = 0; i < marks.length; i++) for (let k = i + 1; k < marks.length; k++) assert.ok(Math.hypot(marks[i].x - marks[k].x, marks[i].z - marks[k].z) > 4.5, `two marks at ${marks[i].x}, ${marks[i].z}`);
});

test('solid lines at 3.55 m, or 5.15 m with three lanes, never double, cross a lane or end', () => {
  const { Edge } = roads, uses = new Map();
  let beside = 0, passing = 0, drive = 0, small = 0;
  for (let i = 0; i < Edge.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => point(Edge, Edge.indices[i + k]));
    const x = (a[0] + b[0] + c[0]) / 3, z = (a[2] + b[2] + c[2]) / 3;
    if (onResort(x, z)) {
      const places = resortPlaces(x, z).filter(p => p.away < halfAt(p.name, p.s) + 14);
      // Near a junction the lines turn the corner, and broken ones cross the lane that gives way.
      if (places.length === 1 && nearestLoopPoint(x, z).away > 16 && outsideYard(x, z) > 9) { const out = places[0].away - halfAt(places[0].name, places[0].s); small++; assert.ok(out > -1.4 && out < -0.6, `line ${out} m from the edge of ${places[0].name} at ${x}, ${z}`); }
      continue;
    }
    if (onDrive(x, z)) { drive++; assert.ok(Math.min(outsideLane(x, z), outsideYard(x, z) + 1.15) > -2.2, `line in the way on the drive at ${x}, ${z}`); continue; }
    const circle = inCircle(x, z) - TURNAROUND + HALF;
    const middle = Math.min(fromMiddle(x, z), circle > -HALF ? circle : Infinity), split = onSplit(x, z), aside = split && Math.min(...[medianAt, lowerWallAt].map(at => Math.abs(split.across - at(split.d))));
    // Beside the wall each way has a line of its own.
    if (split && aside < 1.6) { assert.ok(!hasWall(split.d) || aside > MEDIAN_HALF + 0.05, `under the wall at ${split.d}: ${aside}`); beside++; continue; }
    // Past a lay-by the line is broken and stays with its lane; in the car park short ones divide the bays.
    const wider = split ? laybyAt(split.d, split.across) : 0;
    if (wider > 0.05) { passing++; assert.ok(Math.abs(middle + wider - 3.55) < 0.25 || LAYBYS.some(({ bays, from, to }) => bays && split.d > from && split.d < to) && middle > 0.9 && middle < 5.6, `${split.d}: line ${middle + wider} m from the middle`); continue; }
    const loop = nearestLoopPoint(x, z), out = loop.away < climbClearance(x, z) ? edgeShift(loop.distance) : 0;
    // Where the drive leaves, it turns away in a small bow.
    assert.ok(middle - out > 3.35 && middle - out < (outsideSideRoads(x, z) < 1 ? 5.6 : 4.6), `line ${middle.toFixed(2)} m from the middle at ${x}, ${z}`);
    for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const key = [Edge.indices[i + p], Edge.indices[i + q]].sort((m, n) => m - n).join(); uses.set(key, (uses.get(key) ?? 0) + 1); }
  }
  assert.ok(beside > 40000 && passing > 300 && drive > 300 && small > 3000, `${beside}, ${passing} and ${small} triangles`);
  // Every piece is a ring: across its width no edge is left with one triangle.
  for (const [key, count] of uses) if (count === 1) { const [p, q] = key.split(',').map(i => point(Edge, +i)); if (LAYBYS.some(({ from, to }) => { const at = onSplit(p[0], p[2]); return at && at.d > from - 4 && at.d < to + 4; }) || outsideSideRoads(p[0], p[2]) < 1) continue; assert.ok(p && q && Math.abs(+key.split(',')[0] - +key.split(',')[1]) !== 1, 'a line ends'); }
});

test('rails run round in closed lines, clear of the pavement, with rounded ends between two roads and inside tight bends', () => {
  const uses = new Map(), { CollisionRail } = roads;
  for (let i = 0; i < CollisionRail.indices.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) {
    const [a, b] = [CollisionRail.indices[i + p], CollisionRail.indices[i + q]], [m, n] = [point(CollisionRail, a), point(CollisionRail, b)];
    if (Math.hypot(m[0] - n[0], m[2] - n[2]) < 1e-6) { const key = Math.min(a, b); uses.set(key, (uses.get(key) ?? 0) + 1); }
  }
  assert.ok([...uses.values()].every(count => count === 2), `${[...uses.values()].filter(count => count !== 2).length} open ends`);
  for (let i = 0; i < CollisionRail.positions.length / 3; i++) { const [x, , z] = point(CollisionRail, i); assert.ok(outsideClimb(x, z) > 0.55 && loopClearance(x, z) > HALF + 0.55, `${x}, ${z}`); }
  let sharpest = 0;
  for (const { places } of outline()) places.forEach((p, i) => { const q = places.at(i - 1); sharpest = Math.max(sharpest, Math.acos(Math.min(1, p.ox * q.ox + p.oz * q.oz))); });
  assert.ok(sharpest < 0.45, `the edge turns by ${sharpest} at once`);
});

test('kerb, ledge and rail lie side by side everywhere', () => {
  for (const { places } of outline()) for (const { x, z, ox, oz } of places) for (const [out, least] of [[RAIL - HALF, RAIL], [LEDGE - HALF, LEDGE]]) {
    const px = x + ox * out, pz = z + oz * out;
    assert.ok(Math.min(away(px, pz), inCircle(px, pz) - TURNAROUND + HALF) > least - 0.12, `${px}, ${pz}`);
  }
});

test('the wall is closed, stands between the two ways and leaves its gaps and the toll open', () => {
  const { Median, MedianLight, MedianDark, CollisionMedian } = roads, seen = new Set(), lower = new Set();
  for (const mesh of [Median, MedianLight, MedianDark, CollisionMedian]) for (let i = 0; i < mesh.positions.length / 3; i++) {
    const [x, y, z] = point(mesh, i), { d, across } = onSplit(x, z), along = d - TOLL.distance;
    if (Math.abs(across - lowerWallAt(d)) < MEDIAN_HALF + 0.12 && bandAt(d) > TWO_WALLS - 0.1) {
      // The second wall stands on the level of the way down.
      const foot = y - climbFrame(d).point.y + dropAt(d);
      assert.ok(foot > -0.5 && foot < 1.55, `${foot} m above the way down at ${d}`);
      if (mesh === CollisionMedian) lower.add(Math.floor(d / 10));
      continue;
    }
    assert.ok(Math.abs(across - medianAt(d)) < MEDIAN_HALF + 0.12, `${across} m across at ${d}`);
    assert.ok(hasWall(d) || WALL.gaps.some(at => Math.abs(Math.abs(d - at) - WALL.gap / 2) < 0.2) || Math.min(Math.abs(d - WALL.from), Math.abs(d - WALL.to)) < 0.2, `in a gap at ${d}`);
    assert.ok(along < MEDIAN.from + 0.2 || along > MEDIAN.to - 0.2, 'the toll builds its own');
    if (mesh === CollisionMedian) seen.add(Math.floor(d / 10));
  }
  for (let d = WALL.from + 15; d < WALL.to - 15; d += 10) if ([-12, 0, 12].every(o => hasWall(d + o)) && (d < TOLL.distance + MEDIAN.from - 12 || d > TOLL.distance + MEDIAN.to + 12)) assert.ok(seen.has(Math.floor(d / 10)), `no wall at ${d}`);
  for (let d = WALL.from + 15; d < WALL.to - 15; d += 10) if ([-12, 0, 12].every(o => bandAt(d + o) > TWO_WALLS && WALL.gaps.every(at => Math.abs(d + o - at) > WALL.gap / 2 + 1))) assert.ok(lower.has(Math.floor(d / 10)), `no wall beside the way down at ${d}`);
  // Every edge belongs to two triangles, so nothing gets inside.
  const at = i => point(CollisionMedian, i).map(v => v.toFixed(3)).join(), edges = new Map();
  for (let i = 0; i < CollisionMedian.indices.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const key = [at(CollisionMedian.indices[i + p]), at(CollisionMedian.indices[i + q])].sort().join('|'); edges.set(key, (edges.get(key) ?? 0) + 1); }
  assert.ok([...edges.values()].every(count => count % 2 === 0), `${[...edges.values()].filter(count => count % 2).length} open edges`);
});

test('both ways are level across, and the ground between them has no holes', () => {
  const { Verge, CollisionGround } = roads, { indices, positions } = CollisionGround, length = Math.round(WALL.to - WALL.from);
  let area = 0, wanted = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => point(CollisionGround, indices[i + k]));
    area += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2;
  }
  for (let s = 0; s < length; s++) {
    const d = WALL.from + s, { point: middle, right, tangent } = climbFrame(d), next = climbFrame(d + 1);
    if (bandAt(d) > TWO_WALLS && WALL.gaps.every(at => Math.abs(d - at) >= WALL.gap / 2)) {
      const width = bandAt(d) - 2 * MEDIAN_HALF, bend = Math.atan2(tangent.x * next.tangent.z - tangent.z * next.tangent.x, tangent.x * next.tangent.x + tangent.z * next.tangent.z);
      wanted += width * (1 - Math.abs(bend) * Math.sign(bend) * (width / 2 - medianAt(d)));
    }
    const at = across => climbSurfaceAt(d, middle.x + right.x * across, middle.z + right.z * across) - middle.y;
    for (const across of [medianAt(d) - 0.2, 1, 8]) assert.ok(Math.abs(at(across)) < 1e-6, `way up at ${d}`);
    for (const across of [lowerWallAt(d) - 0.4, downAt(d), downAt(d) - 5]) if (bandAt(d) > 1) assert.ok(Math.abs(at(across) + dropAt(d)) < 1e-6, `way down at ${d}`);
  }
  assert.ok(wanted > 40000 && Math.abs(area / wanted - 1) < 0.04, `${area.toFixed(0)} m2 of ground, not ${wanted.toFixed(0)}`);
  assert.ok(positions.length > 0 && Verge.positions.length > positions.length);
});

test('posts stand on the rail on both roads', () => {
  const posts = railPosts(9);
  const small = ROAD_NAMES.reduce((sum, name) => sum + Array.from({ length: Math.floor(roadLength(name)) }).filter((_, s) => !inTunnel(name, s)).length, 0);
  assert.ok(Math.abs(posts.length - 2 * (CLIMB_LENGTH + ROAD_LENGTH + small) / 9) < 120, `${posts.length}`);
  for (const { p, out, side, road, d } of posts) {
    const off = Math.min(away(p.x, p.z), inCircle(p.x, p.z) - TURNAROUND + HALF);
    assert.ok(off > RAIL - 0.12 && off < RAIL + 2.6, `${off} at ${road} ${d}: ${p.x} ${p.z}`);
    if (road !== 'loop') continue;
    const { right } = roadFrame(d / ROAD_LENGTH);
    assert.ok((right.x * out.x + right.z * out.z) * side > -0.2);
  }
});

test('where a wall takes over from the verge, the space under the verge is closed', () => {
  const { Verge, Wall } = buildRoads({ heightAt: (x, z) => Math.floor(-z / 40) % 2 || nearestLoopPoint(x, z).away > 30 ? -1e4 : roadSurfaceHeightAt(x, z) - 0.6 }), uses = new Map(), walls = new Set();
  const edges = (mesh, visit) => { for (let i = 0; i < mesh.indices.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) visit(mesh.indices[i + p], mesh.indices[i + q]); };
  const key = (mesh, a, b) => [point(mesh, a), point(mesh, b)].map(String).sort().join('|');
  // The ground between the two ways ends at their walls.
  edges(Verge, (a, b) => { const [x, , z] = point(Verge, a); if (Math.abs(a - b) === 1 && outsideClimb(x, z) > -0.5) uses.set([a, b].sort((m, n) => m - n).join(), (uses.get([a, b].sort((m, n) => m - n).join()) ?? 0) + 1); });
  edges(Wall, (a, b) => walls.add(key(Wall, a, b)));
  const ends = [...uses].filter(([, count]) => count === 1).map(([edge]) => edge.split(',').map(Number));
  assert.ok(ends.length > 200, `${ends.length}`);
  const open = ends.filter(([a, b]) => !walls.has(key(Verge, a, b)));
  assert.equal(open.length, 0, `${open.length} of ${ends.length} open, first at ${point(Verge, open[0]?.[0] ?? 0)}`);
  // Those faces look away from the verge: just behind each, the verge goes on; in front of it there is none.
  const middles = [];
  for (let i = 0; i < Verge.indices.length; i += 3) { const p = [0, 1, 2].map(k => point(Verge, Verge.indices[i + k])); middles.push([0, 2].map(axis => (p[0][axis] + p[1][axis] + p[2][axis]) / 3)); }
  const known = new Set(ends.map(([a, b]) => key(Verge, a, b)));
  let checked = 0;
  for (let i = 0; i < Wall.indices.length; i += 3) {
    const ids = [0, 1, 2].map(k => Wall.indices[i + k]), p = ids.map(id => point(Wall, id));
    if (![[0, 1], [1, 2], [2, 0]].some(([m, n]) => known.has(key(Wall, ids[m], ids[n])))) continue;
    const u = [0, 1, 2].map(axis => p[1][axis] - p[0][axis]), v = [0, 1, 2].map(axis => p[2][axis] - p[0][axis]), n = [u[1] * v[2] - u[2] * v[1], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    const [x, z] = [0, 2].map(axis => (p[1][axis] + p[2][axis]) / 2), near = to => Math.min(...middles.map(m => Math.hypot(m[0] - x - n[0] / l * to, m[1] - z - n[1] / l * to)));
    if (++checked <= 40) assert.ok(near(-0.7) < near(0.7), `inside out at ${x}, ${z}`);
  }
  assert.ok(checked > 40);
});

/** Height of the pavement at a point, from the triangles near it; undefined beside it. */
const paved = (() => {
  const { indices } = roads.Pavement, cells = new Map(), key = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  for (let i = 0; i < indices.length; i += 3) {
    const t = [0, 1, 2].map(k => point(roads.Pavement, indices[i + k])), [x, z] = [0, 2].map(axis => t.map(p => p[axis]));
    for (let a = Math.floor(Math.min(...x) / 4); a <= Math.floor(Math.max(...x) / 4); a++) for (let b = Math.floor(Math.min(...z) / 4); b <= Math.floor(Math.max(...z) / 4); b++) {
      const k = `${a},${b}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(t);
    }
  }
  return (x, y, z) => {
    let top;
    for (const [a, b, c] of cells.get(key(x, z)) ?? []) {
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      if (Math.abs(area) < 1e-6) continue;
      const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const h = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
      // Another leg may pass above or below.
      if (Math.abs(h - y) < 1) top = Math.max(top ?? -Infinity, h);
    }
    return top;
  };
})();
/** Points of a mesh lying more than `depth` m under the pavement or, when `over`, above it. */
const against = (mesh, wrong) => Array.from({ length: mesh.positions.length / 3 }, (_, i) => point(mesh, i)).filter(([x, y, z]) => { const h = paved(x, y, z); return h !== undefined && wrong(y - h, x, z); });

test('the edge lines lie on the pavement, not in it', () => {
  // At the mouth of the turning circle two surfaces meet.
  const sunk = against(roads.Edge, (above, x, z) => above < -0.05 && inCircle(x, z) > TURNAROUND + 3);
  assert.equal(sunk.length, 0, `${sunk.length} points, first ${sunk[0]}`);
});

test('the shoulder does not show through the pavement', () => {
  const inner = against(roads.Shoulder, (above, x, z) => above > 0.001 && away(x, z) < HALF - 0.05);
  assert.equal(inner.length, 0, `${inner.length} points, first ${inner[0]}`);
});
