import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH, climbClearance, climbFrame, climbLegs, climbSurfaceAt, outsideClimb, TURNAROUND } from '../../components/game/environment/climb.ts';
import { bandAt, downAt, dropAt, hasWall, laybyAt, LAYBYS, lowerWallAt, MEDIAN, MEDIAN_HALF, medianAt, PLAZA_REACH, plazaExtra, SPLIT, splitAt, TOLL, TWO_WALLS, WALL } from '../../components/game/environment/toll.ts';
import { outsideYard, yardLevel } from '../../components/game/environment/hotelDrive.ts';
import { drawnDivider, drawnEdge, drawnKerb } from '../../components/game/environment/roadsideTable.ts';
import { ROUTE_LENGTH, routeFrame } from '../../components/game/environment/route.ts';
import { PARTING_LINE } from '../../components/game/environment/papanSuhu.ts';
import { halfAt, halfOf, HILL_ROADS, inTunnel, outsideOf, outsideResort, resortFrame, resortPlaces, ROAD_NAMES, roadLength, SQUARE_ENDS, TUNNELS } from '../../components/game/environment/resortRoads.ts';
import { outsideRoof, PARKING_RAMP, ROOF_ENTRANCES, roofLevel } from '../../components/game/environment/roofDeck.ts';
import { STRIP } from '../../components/game/environment/roofStrip.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { edgeShift, loopClearance, NARROW_LANE, nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadFrame, roadSurfaceHeightAt, THREE_LANES, thirdLaneAt } from '../../components/game/environment/track.ts';
import { across } from './beds.mjs';
import { readGround } from './ground.mjs';
import { buildRoads, LEDGE, outline, RAIL, railPosts } from './road.mjs';

// Level ground close below the road, so that only the road itself is under test.
const roads = buildRoads({ heightAt: () => -1e4 }), HALF = ROAD_WIDTH / 2, start = climbFrame(0).point;
/** From the middle of the climb or the loop. */
const fromMiddle = (x, z) => Math.min(climbClearance(x, z), nearestLoopPoint(x, z).away);
const away = (x, z) => Math.min(climbClearance(x, z), loopClearance(x, z)), inCircle = (x, z) => Math.hypot(x - start.x, z - start.z);
const point = (mesh, i) => Array.from(mesh.positions.subarray(i * 3, i * 3 + 3));

/** Whether a place lies in the car park or on a small road of the resort, where the loop does not claim it. */
const inYard = (x, z) => nearestLoopPoint(x, z).away > HALF - 0.5 && outsideYard(x, z) < 0;
const onResort = (x, z) => nearestLoopPoint(x, z).away > HALF - 0.5 && outsideResort(x, z) < 0;

/** Whether a place lies on the asphalt that joins two small roads, past the edge of either. */
const inJoin = (x, z) => nearestLoopPoint(x, z).away > 16 && outsideResort(x, z) < 1.4 && resortPlaces(x, z).filter(p => outsideOf(p) < 14).length > 1;
/** Whether a point lies on the deck of the car park, which laps 0.7 m over the end of each way in. */
const onDeck = ([x, y, z]) => outsideRoof(x, z) < 0.75 && Math.abs(y - roofLevel(x, z)) < 0.1;
/** Where the barriers of small roads end: against the one round the deck, and in the car park below it. */
const ENDS_INSIDE = [...ROOF_ENTRANCES, 'roofLower'];
/** Whether a point belongs to the barrier round the deck and the opening in it, which stands right on their edge. */
const onParapet = ([x, y, z]) => Math.abs(outsideRoof(x, z)) < 0.01 && [-0.1, 1.6].some(high => Math.abs(y - roofLevel(x, z) - high) < 0.01);

const PARKING_RAMP_TOP = { x: PARKING_RAMP.top, z: PARKING_RAMP.z };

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
  for (let i = 0; i < roads.Pavement.positions.length / 3; i++) { const [x, y, z] = point(roads.Pavement, i); assert.ok(away(x, z) < HALF + 1.6 || inCircle(x, z) < TURNAROUND + 0.01 || onDeck([x, y, z]), `${x}, ${z}`); }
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
  // On the two roads of the hill with two ways most of it is solid.
  for (const name of ROAD_NAMES.filter(name => !['hill', 'service'].includes(name))) {
    // Single lanes have no line in their middle.
    const alone = halfOf(name) < 4, own = every.filter(({ x, z }) => onResort(x, z) && resortPlaces(x, z).some(p => p.name === name && p.away < 0.3)), wanted = Array.from({ length: Math.floor(roadLength(name)) }, (_, s) => resortFrame(name, s))
      .filter(({ x, z }, s) => !inTunnel(name, s) && nearestLoopPoint(x, z).away > HALF + 1 && outsideYard(x, z) > 1 && resortPlaces(x, z).every(p => p.name === name || outsideOf(p) > 1)).length / 12 * +!alone;
    assert.ok(Math.abs(own.length - wanted) < (alone ? 0.5 : 3) && own.every(({ length, x, z }) => length > 4 || Object.values(TUNNELS[name] ?? []).some(end => { const f = resortFrame(name, end); return Math.hypot(f.x - x, f.z - z) < 4; })), `${own.length} marks on ${name}, not ${wanted}`);
  }
  assert.equal(every.filter(({ x, z }) => inYard(x, z)).length, 0, 'none in the car park');
  // Metres left of the loop's middle; the climb's own marks run down its middle.
  const beside = ({ x, z, loop }) => { const { point, right } = roadFrame(loop.distance / ROAD_LENGTH); return (x - point.x) * right.x + (z - point.z) * right.z; };
  const undivided = every.filter(({ x, z }) => !onSplit(x, z) && !inYard(x, z) && !onResort(x, z)), onRight = mark => mark.loop.away < 3 && thirdLaneAt(mark.loop.distance) > 0.8 && beside(mark) < 0;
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

/** Roads whose lines are yellow, and those to a barrier without any. */
const YELLOW = [...HILL_ROADS, 'passage'], BARE = ['roofWest', 'roofEast'];
test('solid lines at 3.55 m, or 5.15 m with three lanes, never double, cross a lane or end', () => {
  const { Edge } = roads, uses = new Map();
  let beside = 0, passing = 0, yard = 0, small = 0;
  for (let i = 0; i < Edge.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => point(Edge, Edge.indices[i + k]));
    const x = (a[0] + b[0] + c[0]) / 3, z = (a[2] + b[2] + c[2]) / 3;
    // Roads that lead nowhere have a line across their end.
    if (resortPlaces(x, z).some(p => p.name in SQUARE_ENDS && Math.abs(p.s - SQUARE_ENDS[p.name] * roadLength(p.name)) < 1.5 && outsideOf(p) < 0)) continue;
    if (onResort(x, z) || inJoin(x, z)) {
      const places = resortPlaces(x, z).filter(p => outsideOf(p) < 14);
      // The hill has yellow lines, which have a test of their own.
      if (places.some(p => YELLOW.includes(p.name))) continue;
      // Near a junction the lines turn the corner, and broken ones cross the lane that gives way.
      if (places.length === 1 && nearestLoopPoint(x, z).away > 16 && outsideYard(x, z) > 9) { const out = outsideOf(places[0]), line = halfOf(places[0].name) < 4 ? -0.5 : -1.3; small++; assert.ok(Math.abs(out - line) < 0.15, `line ${out} m from the edge of ${places[0].name} at ${x}, ${z}`); }
      continue;
    }
    if (inYard(x, z)) { yard++; continue; }
    const circle = inCircle(x, z) - TURNAROUND + HALF;
    const middle = Math.min(fromMiddle(x, z), circle > -HALF ? circle : Infinity), split = onSplit(x, z), aside = split && Math.min(...[medianAt, lowerWallAt].map(at => Math.abs(split.across - at(split.d))));
    // Beside the wall each way has a line of its own.
    if (split && aside < 1.6) { assert.ok(!hasWall(split.d) || aside > MEDIAN_HALF + 0.05, `under the wall at ${split.d}: ${aside}`); beside++; continue; }
    // Past a lay-by the line is broken and stays with its lane; in the car park short ones divide the bays.
    const wider = split ? laybyAt(split.d, split.across) : 0;
    if (wider > 0.05) { passing++; assert.ok(Math.abs(middle + wider - 3.55) < 0.25 || LAYBYS.some(({ bays, from, to }) => bays && split.d > from && split.d < to) && middle > 0.9 && middle < 5.6, `${split.d}: line ${middle + wider} m from the middle`); continue; }
    const loop = nearestLoopPoint(x, z), out = loop.away < climbClearance(x, z) ? edgeShift(loop.distance) : 0;
    // Where a side road leaves, it turns away in a small bow.
    assert.ok(middle - out > 3.35 && middle - out < (outsideSideRoads(x, z) < 1 ? 5.6 : 4.6), `line ${middle.toFixed(2)} m from the middle at ${x}, ${z}`);
    for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const key = [Edge.indices[i + p], Edge.indices[i + q]].sort((m, n) => m - n).join(); uses.set(key, (uses.get(key) ?? 0) + 1); }
  }
  assert.ok(beside > 40000 && passing > 300 && yard < 200 && small > 3000, `${beside}, ${passing} and ${small} triangles`);
  // Every piece is a ring: across its width no edge is left with one triangle.
  for (const [key, count] of uses) if (count === 1) { const [p, q] = key.split(',').map(i => point(Edge, +i)); if (LAYBYS.some(({ from, to }) => { const at = onSplit(p[0], p[2]); return at && at.d > from - 4 && at.d < to + 4; }) || outsideSideRoads(p[0], p[2]) < 1) continue; assert.ok(p && q && Math.abs(+key.split(',')[0] - +key.split(',')[1]) !== 1, `a line ends at ${p}`); }
});

test('rails run round in closed lines, clear of the pavement, with rounded ends between two roads and inside tight bends', () => {
  const uses = new Map(), parapet = new Map(), { CollisionRail } = roads;
  for (let i = 0; i < CollisionRail.indices.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) {
    const [a, b] = [CollisionRail.indices[i + p], CollisionRail.indices[i + q]], [m, n] = [point(CollisionRail, a), point(CollisionRail, b)];
    if (Math.hypot(m[0] - n[0], m[2] - n[2]) > 1e-6) continue;
    // The barrier round the roof is built of single pieces, which have to meet in place.
    const onRoof = [0, 1, 2].every(k => onParapet(point(CollisionRail, CollisionRail.indices[i + k]))), counts = onRoof ? parapet : uses, key = onRoof ? `${m[0].toFixed(3)},${m[2].toFixed(3)}` : Math.min(a, b);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  // It is open only where cars drive in, at the ramp from below, and where the raised strip has an end wall of its own.
  const ways = [...ROOF_ENTRANCES.map(name => resortFrame(name, roadLength(name))), PARKING_RAMP_TOP, { x: STRIP.east, z: PARKING_RAMP.z }], ends = [...parapet].filter(([, count]) => count !== 2).map(([key]) => key.split(',').map(Number));
  assert.ok(parapet.size > 900 && ends.length === ways.length * 2, `${parapet.size} pieces with ${ends.length} ends round the roof`);
  for (const { x, z } of ways) assert.equal(ends.filter(end => Math.hypot(end[0] - x, end[1] - z) < 7).length, 2, `the way in at ${x}, ${z}`);
  // Those of the ways into the car park end there, one on either hand.
  const open = [...uses].filter(([, count]) => count !== 2).map(([i]) => point(CollisionRail, i));
  for (const name of ENDS_INSIDE) {
    const { x, z } = resortFrame(name, roadLength(name)), own = open.filter(p => Math.hypot(p[0] - x, p[2] - z) < 7);
    assert.ok(own.length === 2 && own.every(p => name === 'roofLower' ? outsideRoof(p[0], p[2]) < 0 : Math.abs(outsideRoof(p[0], p[2])) < 0.2), `${own.length} ends at ${name}`);
  }
  assert.equal(open.length, ENDS_INSIDE.length * 2, `${open.length} open ends`);
  for (let i = 0; i < CollisionRail.positions.length / 3; i++) { const [x, y, z] = point(CollisionRail, i); if (!onParapet([x, y, z])) assert.ok(outsideClimb(x, z) > 0.55 && loopClearance(x, z) > HALF + 0.5, `${x}, ${z}`); }
  let sharpest = 0;
  for (const { places } of outline()) places.forEach((p, i) => { const q = places.at(i - 1); sharpest = Math.max(sharpest, Math.acos(Math.min(1, p.ox * q.ox + p.oz * q.oz))); });
  assert.ok(sharpest < 0.45, `the edge turns by ${sharpest} at once`);
});

test('kerb, ledge and rail lie side by side everywhere', () => {
  for (const { places } of outline()) for (const { x, z, ox, oz, nose } of places) for (const [out, least] of [[RAIL - HALF, RAIL], [LEDGE - HALF, LEDGE]]) {
    // Where the hairpin passes the way up closely, their ledges share a strip of a metre and a half, and the rail moves to where both have room.
    if (nose < 1.3) continue;
    const px = x + ox * out, pz = z + oz * out;
    assert.ok(Math.min(away(px, pz), inCircle(px, pz) - TURNAROUND + HALF) > least - 0.14, `${px}, ${pz}`);
  }
});

test('the wall is closed, stands between the two ways and leaves its gaps and the toll open', () => {
  const { Median, MedianLight, MedianDark, CollisionMedian } = roads, seen = new Set(), lower = new Set();
  // Other dividers than concrete are drawn by scenery/dividers.mjs; a stretch under 3 m takes the type of its neighbour.
  const isConcrete = (d, way) => [-3, 0, 3].some(o => ['concrete', 'today'].includes(drawnDivider(d + o, way)));
  for (const mesh of [Median, MedianLight, MedianDark, CollisionMedian]) for (let i = 0; i < mesh.positions.length / 3; i++) {
    const [x, y, z] = point(mesh, i), { d, across } = onSplit(x, z), along = d - TOLL.distance;
    if (Math.abs(across - lowerWallAt(d)) < MEDIAN_HALF + 0.12 && bandAt(d) > TWO_WALLS - 0.1) {
      // The second wall stands on the level of the way down.
      const foot = y - climbFrame(d).point.y + dropAt(d);
      assert.ok(foot > -0.5 && foot < 1.55, `${foot} m above the way down at ${d}`);
      assert.ok(mesh === CollisionMedian || isConcrete(d, 'down'), `concrete beside the way down at ${d}`);
      if (mesh === CollisionMedian) lower.add(Math.floor(d / 10));
      continue;
    }
    assert.ok(Math.abs(across - medianAt(d)) < MEDIAN_HALF + 0.12, `${across} m across at ${d}`);
    assert.ok(hasWall(d) || WALL.gaps.some(at => Math.abs(Math.abs(d - at) - WALL.gap / 2) < 0.2) || Math.min(Math.abs(d - WALL.from), Math.abs(d - WALL.to)) < 0.2, `in a gap at ${d}`);
    assert.ok(along < MEDIAN.from + 0.2 || along > MEDIAN.to - 0.2, 'the toll builds its own');
    assert.ok(mesh === CollisionMedian || isConcrete(d, 'up'), `concrete at ${d}`);
    if (mesh === CollisionMedian) seen.add(Math.floor(d / 10));
  }
  for (let d = WALL.from + 15; d < WALL.to - 15; d += 10) if ([-12, 0, 12].every(o => hasWall(d + o)) && (d < TOLL.distance + MEDIAN.from - 12 || d > TOLL.distance + MEDIAN.to + 12)) assert.ok(seen.has(Math.floor(d / 10)), `no wall at ${d}`);
  for (let d = WALL.from + 15; d < WALL.to - 15; d += 10) if ([-12, 0, 12].every(o => bandAt(d + o) > TWO_WALLS && WALL.gaps.every(at => Math.abs(d + o - at) > WALL.gap / 2 + 1))) assert.ok(lower.has(Math.floor(d / 10)), `no wall beside the way down at ${d}`);
  // Every edge belongs to two triangles, so nothing gets inside.
  const at = i => point(CollisionMedian, i).map(v => v.toFixed(3)).join(), edges = new Map();
  for (let i = 0; i < CollisionMedian.indices.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const key = [at(CollisionMedian.indices[i + p]), at(CollisionMedian.indices[i + q])].sort().join('|'); edges.set(key, (edges.get(key) ?? 0) + 1); }
  assert.ok([...edges.values()].every(count => count % 2 === 0), `${[...edges.values()].filter(count => count % 2).length} open edges`);
});

test('the wall is yellow and black where the survey saw it so, and plain between those places', () => {
  const look = d => {
    const { point: { x, z }, right } = climbFrame(d), px = x + right.x * medianAt(d), pz = z + right.z * medianAt(d);
    // The top edge of the wall, within the length of one piece.
    return ['Median', 'MedianLight', 'MedianDark'].filter(name => Array.from({ length: roads[name].positions.length / 3 }, (_, i) => point(roads[name], i)).some(p => Math.hypot(p[0] - px, p[2] - pz) < 2.2));
  };
  for (const d of [630, 660, 690, 3570, 3600, 3650, 4775, 4800, 4825]) assert.deepEqual(look(d), ['MedianLight', 'MedianDark'], `at ${d}`);
  for (const d of [590, 740, 3500, 4600, 4843]) assert.deepEqual(look(d), ['Median'], `at ${d}`);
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
  const small = ROAD_NAMES.filter(name => !YELLOW.includes(name) && !BARE.includes(name)).reduce((sum, name) => sum + Array.from({ length: Math.floor(roadLength(name)) }).filter((_, s) => !inTunnel(name, s)).length, 0);
  // Over the deep drop on all sides of this test every verge has a rail too.
  const steel = [1, -1].reduce((sum, side) => sum + Array.from({ length: Math.floor(ROUTE_LENGTH) }).filter((_, at) => ['rail', 'today', 'verge'].includes(drawnEdge(at, side))).length, 0);
  assert.ok(Math.abs(posts.length - (steel + 2 * small) / 9) < 120, `${posts.length}, not ${(steel + 2 * small) / 9}`);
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
  for (const name of ['Edge', 'Center', 'Yellow']) {
    const sunk = against(roads[name], (above, x, z) => above < (name === 'Edge' ? -0.05 : -0.002) && inCircle(x, z) > TURNAROUND + 3 && (name !== 'Yellow' || outsideSideRoads(x, z) < -0.1));
    assert.equal(sunk.length, 0, `${name}: ${sunk.length} points, first ${sunk[0]}, on ${sunk[0] && roadSurfaceHeightAt(sunk[0][0], sunk[0][2])}, ${sunk[0] && paved(...sunk[0])}`);
  }
});

test('the shoulder does not show through the pavement', () => {
  const inner = against(roads.Shoulder, (above, x, z) => above > 0.001 && away(x, z) < HALF - 0.05);
  assert.equal(inner.length, 0, `${inner.length} points, first ${inner[0]}`);
});

/** Ground close below the roads up to the car park, as the hill has it there. */
const byHill = (x, z) => resortPlaces(x, z).some(p => HILL_ROADS.includes(p.name) && p.away < 20);
const laid = buildRoads({ heightAt: (x, z) => byHill(x, z) ? roadSurfaceHeightAt(x, z) - 0.2 : -1e4 });
const hillPlaces = HILL_ROADS.flatMap(name => Array.from({ length: Math.floor(roadLength(name) * 2) }, (_, i) => ({ name, s: i / 2 + 0.2, ...resortFrame(name, i / 2 + 0.2) })));
/** Metres outside everything paved. */
const outsidePaved = (x, z) => Math.min(loopClearance(x, z) - HALF, outsideSideRoads(x, z));

test('the asphalt of the roads up to the car park is whole', () => {
  let checked = 0;
  for (const { name, s, x, z, rx, rz } of hillPlaces) {
    const left = 0.1 - halfAt(name, s, -1), right = halfAt(name, s, 1) - 0.1;
    for (let o = left; o <= right; o += (right - left) / 12) {
      const px = x + rx * o, pz = z + rz * o, y = roadSurfaceHeightAt(px, pz), h = paved(px, y, pz);
      assert.ok(h !== undefined && Math.abs(h - y) < 0.12, `${name} ${s} m, ${o.toFixed(1)}: ${h} instead of ${y}`);
      checked++;
    }
  }
  assert.ok(checked > 15000, `${checked}`);
});

test('nothing beside one of them reaches over the asphalt, kerb or rail of another', () => {
  let checked = 0;
  for (const name of ['Verge', 'Wall', 'Shoulder', 'CollisionRail', 'Rail']) {
    const mesh = laid[name];
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => point(mesh, mesh.indices[i + k]));
      if (!HILL_ROADS.some(road => { const p = resortPlaces(a[0], a[2]).find(q => q.name === road); return p && p.away < 9; })) continue;
      for (let u = 0; u <= 4; u++) for (let v = 0; u + v <= 4; v++) {
        const [x, y, z] = [0, 1, 2].map(axis => a[axis] + (b[axis] - a[axis]) * u / 4 + (c[axis] - a[axis]) * v / 4), out = outsidePaved(x, z), over = y - roadSurfaceHeightAt(x, z);
        assert.ok(out > -0.08 || over < 0.01, `${name} ${over.toFixed(2)} m above the road at ${x}, ${z}`);
        // The ledge with the rail takes 1.2 m on either side.
        if (name === 'Verge') for (const p of resortPlaces(x, z)) {
          const past = outsideOf(p);
          if (!HILL_ROADS.includes(p.name) || past < 0 || past > 1.1) continue;
          const f = resortFrame(p.name, p.s), half = halfAt(p.name, p.s, p.side) / p.away, above = y - roadSurfaceHeightAt(f.x + (x - f.x) * half, f.z + (z - f.z) * half);
          assert.ok(above < 0.02, `verge ${above.toFixed(2)} m above the ledge of ${p.name} at ${x}, ${z}`);
        }
        checked++;
      }
    }
  }
  assert.ok(checked > 30000, `${checked}`);
});

/** Heights above the road at which a line between two places meets the rail that stops cars. */
function railsBetween(a, b) {
  const { positions: p, indices } = laid.CollisionRail, found = [];
  for (let i = 0; i < indices.length; i += 3) {
    const t = [0, 1, 2].map(k => indices[i + k] * 3), feet = t.map(k => [p[k], p[k + 2]]);
    if (feet.every(([x, z]) => Math.hypot(x - a.x, z - a.z) > 40)) continue;
    const side = ([x, z]) => (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x), at = ([x, z]) => ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / Math.hypot(b.x - a.x, b.z - a.z) ** 2;
    const s = feet.map(side), near = feet.findIndex((_, k) => s[k] * s[(k + 1) % 3] < 0);
    if (near < 0) continue;
    const next = (near + 1) % 3, share = at(feet[near]) + (at(feet[next]) - at(feet[near])) * s[near] / (s[near] - s[next]);
    if (share > 0 && share < 1) found.push(share);
  }
  return found.sort((m, n) => m - n).filter((share, i, all) => !i || share - all[i - 1] > 0.02);
}

test('a rail stands on both sides of the land between the way up and the way down', () => {
  let checked = 0;
  for (let s = 0; s < roadLength('up'); s += 2) {
    const a = resortFrame('up', s), down = resortPlaces(a.x, a.z).find(p => p.name === 'down');
    if (!down || down.away > 16 || down.s < 1 || down.s > roadLength('down') - 1) continue;
    const b = resortFrame('down', down.s), between = Array.from({ length: 41 }, (_, i) => outsidePaved(a.x + (b.x - a.x) * i / 40, a.z + (b.z - a.z) * i / 40));
    // Only where both run free, with one piece of land between them.
    if (Math.max(...between) < 1.35 || between.filter((v, i) => i && v > 0 !== between[i - 1] > 0).length !== 2) continue;
    assert.equal(railsBetween(a, b).length, 2, `${s} m, down ${down.s}`);
    checked++;
  }
  assert.ok(checked > 20, `${checked}`);
});

test('the service lane ends at a kerb and a rail', () => {
  const { x, z, tx, tz } = resortFrame('service', 0), back = outline().flatMap(({ places }) => places).filter(p => Math.hypot(p.x - x, p.z - z) < halfAt('service', 0));
  assert.ok(back.some(p => p.ox * tx + p.oz * tz < -0.99), 'the edge runs across');
  for (const o of [-1.5, 0, 1.5]) assert.equal(railsBetween({ x: x + tx * 3 + tz * o, z: z + tz * 3 - tx * o }, { x: x - tx * 3 + tz * o, z: z - tz * 3 - tx * o }).length, 1);
});

/** Triangles of a mesh as their middles. */
const middles = mesh => Array.from({ length: mesh.indices.length / 3 }, (_, i) => { const p = [0, 1, 2].map(k => point(mesh, mesh.indices[i * 3 + k])); return [0, 1, 2].map(axis => (p[0][axis] + p[1][axis] + p[2][axis]) / 3); });
const isPaint = ([x, y, z]) => Math.abs(y - roadSurfaceHeightAt(x, z)) < 0.07 && outsideSideRoads(x, z) < -0.1;
/** Whether a place lies near one along a road, `o` metres aside. */
const near = (list, name, s, o, reach) => { const { x, z, rx, rz } = resortFrame(name, s); return list.some(p => Math.hypot(p[0] - x - rx * o, p[2] - z - rz * o) < reach); };

test('yellow lines run unbroken 0.3 m from the kerbs of the hill and the car park, and white ones only where cars wait or turn', () => {
  const yellow = middles(roads.Yellow).filter(isPaint), white = middles(roads.Edge).filter(isPaint);
  let checked = 0, parting = 0;
  for (const { places } of outline()) for (const { x, z, ox, oz, road } of places) {
    if (!HILL_ROADS.includes(road) && road !== 'yard' || nearestLoopPoint(x, z).away < 14 || resortPlaces(x, z).some(p => !HILL_ROADS.includes(p.name) && outsideOf(p) < 5)) continue;
    const at = [x - ox * 0.3, z - oz * 0.3];
    // Round the strip between the two ways at the main road it is white.
    if (PARTING_LINE.some(p => Math.hypot(p.x - x, p.z - z) < 1.7)) { parting++; assert.ok(white.some(p => Math.hypot(p[0] - at[0], p[2] - at[1]) < 1.3) && !yellow.some(p => Math.hypot(p[0] - at[0], p[2] - at[1]) < 0.2), `no white line at ${x}, ${z}`); continue; }
    assert.ok(yellow.some(p => Math.hypot(p[0] - at[0], p[2] - at[1]) < 1.3), `no line on ${road} at ${x}, ${z}`);
    assert.ok(!white.some(p => Math.hypot(p[0] - at[0], p[2] - at[1]) < 0.3) || road === 'down' || road === 'rampOut' || road === 'service', `white line on ${road} at ${x}, ${z}`);
    checked++;
  }
  assert.ok(checked > 850 && parting > 40, `${checked}, ${parting}`);
  // Far from junctions nothing white lies on the single lanes and the hill.
  for (const [x, , z] of white) { const at = resortPlaces(x, z).filter(p => outsideOf(p) < 0); if (at.length === 1 && ['rampIn', 'up', 'hill'].includes(at[0].name) && !(at[0].name === 'rampIn' && Math.abs(at[0].s - 87) < 2.5)) assert.ok(nearestLoopPoint(x, z).away < 14 || outsideYard(x, z) < 9 || outsideOf(resortPlaces(x, z).filter(p => p !== at[0] && p.name !== at[0].name).sort((a, b) => outsideOf(a) - outsideOf(b))[0]) < 3, `white on ${at[0].name} at ${at[0].s}`); }
  for (const [x, , z] of [...yellow, ...white]) assert.ok(!resortPlaces(x, z).some(p => BARE.includes(p.name) && p.s > 14 && outsideOf(p) < 0), `a line on the pale way at ${x}, ${z}`);
});

test('the middle of the hill has a double line, then dashes, then one line, and the service lane a line up to where cars stop', () => {
  const list = middles(roads.Center), has = (name, s, o) => near(list, name, s, o, 0.6);
  for (let s = 6; s < 27; s++) assert.ok(has('hill', s, 0.15) && has('hill', s, -0.15), `${s}`);
  for (let s = 47; s < 104; s++) assert.ok(has('hill', s, 0), `${s}`);
  assert.ok(Array.from({ length: 16 }, (_, i) => has('hill', 29.5 + i, 0)).includes(false));
  for (let s = 27; s < 38; s++) assert.ok(has('service', s, 0), `${s}`);
  const white = middles(roads.Edge);
  for (const o of [0.5, 2, 3.4]) { assert.ok(near(white, 'service', 39.2, o, 0.7), `no stop line at ${o}`); assert.ok(!near(white, 'service', 39.2, -o, 0.4)); }
});

test('the service lane has an arrow each way, and each lane at the main road has one', () => {
  const every = pieces(roads.Edge).map(ids => ids.map(i => point(roads.Edge, i)));
  for (const [s, side] of [[34, 1], [32, -1]]) {
    const { x, z, tx, tz, rx, rz } = resortFrame('service', s), o = side * halfAt('service', s, side) / 2, cx = x + rx * o, cz = z + rz * o;
    const arrow = every.find(p => p.length < 120 && p.some(q => Math.hypot(q[0] - cx, q[2] - cz) < 0.5) && p.every(q => Math.hypot(q[0] - cx, q[2] - cz) < 2.4));
    const wide = (from, to) => Math.max(...arrow.map(q => [side * ((q[0] - cx) * tx + (q[2] - cz) * tz), Math.abs((q[0] - cx) * rx + (q[2] - cz) * rz)]).filter(([ahead]) => ahead > from && ahead < to).map(([, aside]) => aside));
    assert.ok(arrow && wide(0.2, 1) > 0.45 && wide(-2.3, -0.5) < 0.25 && wide(1.8, 2.3) < 0.25, `${s}`);
  }
  const white = middles(roads.Edge);
  assert.ok(near(white, 'rampIn', 87, 0, 0.6) && near(white, 'rampOut', 42.5, 0, 0.8) && near(white, 'rampOut', 43.7, -1.1, 0.8));
});

test('double yellow bars lie across the way down, six below the car park and six on its lower leg', () => {
  const over = heightOver(roads.Yellow), isYellow = (s, o) => { const { x, z, rx, rz } = resortFrame('down', s), px = x + rx * o, pz = z + rz * o; return Math.abs(over(px, pz) - roadSurfaceHeightAt(px, pz)) < 0.05; };
  for (const [i, s] of [16, 21.5, 27, 32.5, 38, 43.5, 126, 131.2, 136.5, 141.8, 147, 152.3].entries()) for (const side of [-1, 1]) {
    if (i === 5 && side > 0) continue;
    for (let o = 0.4; o < halfAt('down', s, side) - 0.6; o += 0.8) {
      for (const more of [-0.16, 0.16]) assert.ok(isYellow(s + more, side * o), `${s}, ${side * o}`);
    }
  }
  const { Yellow } = roads, at = Array.from({ length: Yellow.positions.length / 3 }, (_, i) => point(Yellow, i)).filter(isPaint).map(([x, , z]) => resortPlaces(x, z).find(p => p.name === 'down' && Math.abs(p.side * p.away) < 2)).filter(Boolean);
  // Between the two stripes the asphalt shows, and nothing yellow lies elsewhere on the lane.
  for (const { s } of at) assert.ok([16, 21.5, 27, 32.5, 38, 43.5, 126, 131.2, 136.5, 141.8, 147, 152.3].some(bar => Math.abs(s - bar) > 0.015 && Math.abs(s - bar) < 0.35), `${s}`);
});

// The one outside the bend at the top stands in a bed: see scenery/papanSuhu.test.mjs.
test('the hill has no steel rail of the road but above the lower leg of the way down', () => {
  const list = middles(roads.Rail).filter(([x, y, z]) => Math.min(...resortPlaces(x, z).filter(p => HILL_ROADS.includes(p.name)).map(outsideOf), outsideYard(x, z)) < 1 && nearestLoopPoint(x, z).away > 12 && resortPlaces(x, z).every(p => HILL_ROADS.includes(p.name) || outsideOf(p) > 3) && Math.abs(y - roadSurfaceHeightAt(x, z)) < 2);
  assert.ok(list.length > 40, `${list.length}`);
  for (const [x, , z] of list) assert.ok(resortPlaces(x, z).some(p => p.name === 'up' && p.s > 37 && p.s < 59 && p.side < 0), `${x}, ${z}`);
});

test('the kerbs of both roads have the colours of the table', () => {
  const KERBS = ['KerbLight', 'KerbYellow', 'KerbDark', 'KerbPlain'], list = Object.fromEntries(KERBS.map(name => [name, middles(roads[name])])), seen = {};
  const WANTED = { yellow: ['KerbYellow', 'KerbDark'], white: ['KerbLight', 'KerbDark'], plain: ['KerbPlain'], none: [] };
  let checked = 0;
  for (let at = 150; at < ROUTE_LENGTH - 150; at += 97) for (const side of [1, -1]) {
    const type = drawnKerb(at, side), { point: { x, z }, right } = routeFrame(at), out = HALF + 0.2 + (at < CLIMB_LENGTH ? plazaExtra(at, side) : 0), px = x + right.x * out * side, pz = z + right.z * out * side;
    // Not where a row ends, a side road leaves, the two ways part or another leg comes near.
    if (type === 'today' || [-4, 4].some(s => drawnKerb(at + s, side) !== type) || outsideSideRoads(px, pz) < 6 || at < CLIMB_LENGTH && splitAt(at) % 1 || Math.abs(away(px, pz) - 0.2 - HALF) > 0.1) continue;
    for (const name of KERBS) assert.equal(list[name].some(p => Math.hypot(p[0] - px, p[2] - pz) < 2.2), WANTED[type].includes(name), `${type} at ${at}, side ${side}: ${name}`);
    checked++; seen[type] = (seen[type] ?? 0) + 1;
  }
  assert.ok(checked >= 40, `${checked}`);
  assert.deepEqual(Object.keys(seen).sort(), ['none', 'plain', 'white', 'yellow']);
});

test('kerbs are black and amber beside the landing pad; between the lanes and along the way down the asphalt goes on to the walls without one', () => {
  const kerb = Object.fromEntries(['KerbLight', 'KerbYellow', 'KerbDark'].map(name => [name, middles(roads[name]).filter(p => !isPaint(p))]));
  const beside = (name, road, s, side) => near(kerb[name], road, s, side * (halfAt(road, s, side) + 0.2), 1.9);
  for (let s = 102; s < 144; s += 3) assert.ok(beside('KerbYellow', 'up', s, 1) && beside('KerbDark', 'up', s, 1) && !beside('KerbLight', 'up', s, 1), `up ${s}`);
  for (let s = 14; s < 144; s += 3) if (outsideOf(resortPlaces(...(({ x, z, rx, rz }) => [x - rx * 4, z - rz * 4])(resortFrame('up', s))).find(p => p.name === 'service') ?? { name: 'service', s: 0, away: 99, side: 1 }) > 3 && s < 143) assert.ok(!['KerbLight', 'KerbYellow', 'KerbDark'].some(name => beside(name, 'up', s, -1)), `up ${s}, inner`);
  for (let s = 20; s < 80; s += 3) for (const side of [-1, 1]) assert.ok(!['KerbLight', 'KerbYellow', 'KerbDark'].some(name => beside(name, 'down', s, side)), `down ${s}`);
  for (let s = 20; s < 36; s += 3) assert.ok(beside('KerbLight', 'roofEast', s, 1) && beside('KerbDark', 'roofEast', s, 1) && !beside('KerbYellow', 'roofEast', s, 1), `roof ${s}`);
});

test('nothing lies across the ends of the ways into the buildings', () => {
  for (const [name, half] of [['roofWest', 2], ['roofEast', 3], ['passage', 2]]) for (let o = -half; o <= half; o++) for (const mesh of ['KerbLight', 'KerbYellow', 'KerbDark']) assert.ok(!near(middles(roads[mesh]), name, roadLength(name), o, 0.5), `${name} ${o}`);
});

/** Height of a triangle mesh at places near the hill, the highest there. */
function heightOver(mesh) {
  const cells = new Map(), key = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const t = [0, 1, 2].map(k => point(mesh, mesh.indices[i + k])), [xs, zs] = [0, 2].map(axis => t.map(p => p[axis]));
    if (!byHill(xs[0], zs[0])) continue;
    for (let a = Math.floor(Math.min(...xs) / 4); a <= Math.max(...xs) / 4; a++) for (let b = Math.floor(Math.min(...zs) / 4); b <= Math.max(...zs) / 4; b++) { const k = `${a},${b}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); }
  }
  return (x, z) => Math.max(-Infinity, ...(cells.get(key(x, z)) ?? []).map(([a, b, c]) => {
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]), u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
    return Math.abs(area) > 1e-6 && u >= 0 && v >= 0 && u + v <= 1 ? a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]) : -Infinity;
  }));
}

/** Height of the asphalt whose edge is less than 0.75 m away, or -Infinity. */
const kerbHeight = (x, z) => Math.max(outsideYard(x, z) < 0.75 ? yardLevel(x, z) : -Infinity, ...resortPlaces(x, z).filter(p => HILL_ROADS.includes(p.name) && outsideOf(p) < 0.75).map(p => {
  const f = resortFrame(p.name, p.s), share = halfAt(p.name, p.s, p.side) / p.away;
  return roadSurfaceHeightAt(f.x + (x - f.x) * share, f.z + (z - f.z) * share);
}));

test('between the lanes no land rises above the straight line from asphalt to asphalt, and narrow beds are closed', async () => {
  const ground = await readGround(), built = buildRoads(ground), over = ['Shoulder', 'Verge'].map(name => heightOver(built[name]));
  let checked = 0, narrow = 0;
  for (const { places, noses } of outline()) for (const { x, z, ox, oz, y, road, mix } of places) {
    if (!['up', 'down', 'yard'].includes(road) || mix) continue;
    const other = across(x, z, ox, oz);
    if (!other || other.gap > 14) continue;
    for (let t = 0.1; t < other.gap; t += 0.2) {
      const px = x + ox * t, pz = z + oz * t, line = y + (other.y - y) * t / other.gap, land = Math.max(...over.map(at => at(px, pz))), hill = ground.heightAt(px, pz);
      // The concrete at the kerb of the upper lane carries the wall there. Some lines cross it at an angle.
      const foot = kerbHeight(px, pz);
      assert.ok(Math.max(land, hill) < Math.max(line, foot) + 0.03, `${(Math.max(land, hill) - line).toFixed(2)} m above the line on ${road} at ${px.toFixed(1)}, ${pz.toFixed(1)}, ${t.toFixed(1)} of ${other.gap.toFixed(1)}`);
      if (other.gap < 5 && noses.every(n => Math.hypot(n.x - px, n.z - pz) > 4)) { narrow++; assert.ok(Math.max(land, hill) > Math.min(y, other.y) - 0.4, `a hole in the bed at ${px.toFixed(1)}, ${pz.toFixed(1)}: ${land}`); }
      checked++;
    }
  }
  assert.ok(checked > 3000 && narrow > 800, `${checked}, ${narrow}`);
});

test('the hairpin keeps a strip of land between it and the way up', () => {
  for (let s = 118; s < 132; s++) {
    const { x, z, rx, rz } = resortFrame('up', s), half = halfAt('up', s, -1), other = across(x - rx * half, z - rz * half, -rx, -rz);
    if (!other) continue;
    const at = half + other.gap / 2, y = roadSurfaceHeightAt(x, z);
    assert.ok(other.gap > 1.4 && paved(x - rx * at, y - 1, z - rz * at) === undefined && paved(x - rx * at, y - 2.4, z - rz * at) === undefined, `paved at ${s}, ${other.gap}`);
  }
});

test('from low on the way up one sees the yellow bars of the way down over the land', async () => {
  const ground = await readGround(), built = buildRoads(ground), over = ['Shoulder', 'Verge', 'Pavement'].map(name => heightOver(built[name])), e = resortFrame('up', 107), eye = [e.x - e.rx * 0.6, roadSurfaceHeightAt(e.x, e.z) + 2.3, e.z - e.rz * 0.6];
  let seen = 0;
  for (const s of [32.5, 38, 43.5]) for (const o of [-3, -1, 1]) {
    const f = resortFrame('down', s), b = [f.x + f.rx * o, 0, f.z + f.rz * o];
    b[1] = roadSurfaceHeightAt(b[0], b[2]) + 0.05;
    if (Array.from({ length: 95 }, (_, i) => (i + 2) / 98).every(t => { const [x, y, z] = eye.map((v, k) => v + (b[k] - v) * t); return Math.max(ground.heightAt(x, z), ...over.map(at => at(x, z))) < y; })) seen++;
  }
  assert.ok(seen >= 6, `${seen} of 9 places`);
});

test('the ground beside the road is made of small triangles only by the hill', () => {
  const hill = HILL_ROADS.flatMap(name => Array.from({ length: Math.floor(roadLength(name) / 5) }, (_, i) => resortFrame(name, i * 5))), { positions: p, indices } = roads.Verge, near = [0, 0], far = [0, 0];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => indices[i + k] * 3), x = p[a], z = p[a + 2], away = Math.min(...hill.map(q => Math.hypot(q.x - x, q.z - z))), list = away < 40 ? near : away > 200 ? far : null;
    if (list) { list[0]++; list[1] += Math.abs((p[b] - x) * (p[c + 2] - z) - (p[b + 2] - z) * (p[c] - x)) / 2; }
  }
  console.log(`triangles per square metre of verge: ${(near[0] / near[1]).toFixed(2)} by the hill, ${(far[0] / far[1]).toFixed(2)} elsewhere, ${far[0]} there`);
  assert.ok(near[0] / near[1] > 3 && far[0] > 5000 && far[0] / far[1] < 0.25);
});
