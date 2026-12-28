// Everything that stands beside the climb from Genting Sempah to the loop, in the loop's shapes and material.
// Distances are metres from Sempah. Whatever faces drivers going down is planned on the same road read backwards.
import { CLIMB_LENGTH, climbFrame, climbSurfaceAt } from '../../components/game/environment/climb.ts';
import { bandAt, laybyAt, dropAt, hasWall, lowerWallAt, PLAZA_REACH, plazaExtra, plazaOpen, SPLIT, splitAt, TOLL, WALL } from '../../components/game/environment/toll.ts';
import { ROAD_WIDTH } from '../../components/game/environment/track.ts';
import { ISLAND } from '../climb/entrance.mjs';
import { readGround } from '../climb/ground.mjs';
import { LEDGE } from '../climb/road.mjs';
import { readMap } from '../climb/sources.mjs';
import { beside, buildMeshes, buildSigns, DIAMOND, forkTurn, GOHTONG, GRID, isClear, LEFT, Mesh, plan, PLATE, planBends, planChevrons, planKilometrePosts, planRailPosts, planRoadside, planSlopes, planTwinLamps, putBendSigns, remaining, RIGHT, roadsideMaterial, ROUND, signPlacer, UP, WHITE } from './roadside.mjs';
import { createAtlas, createTollAtlas } from './signs.mjs';
import { buildEntrance } from './entrance.mjs';
import { buildPapanSuhu } from './papanSuhu.mjs';
import { buildToll } from './toll.mjs';
import { townFootprints } from './towns.mjs';

const split = d => SPLIT * splitAt(d) * (1 - plazaOpen(d));
export const CLIMB = { length: CLIMB_LENGTH, closed: false, at: climbFrame, extra: plazaExtra, split, fall: (d, side) => side < 0 ? dropAt(d) : 0, ground: (d, side) => (side < 0 ? bandAt(d) : 0) + laybyAt(d, side) };
export const DOWN = { length: CLIMB_LENGTH, closed: false, split: d => split(CLIMB_LENGTH - d) + bandAt(CLIMB_LENGTH - d), fall: (d, side) => side > 0 ? dropAt(CLIMB_LENGTH - d) : 0, ground: (d, side) => (side > 0 ? bandAt(CLIMB_LENGTH - d) : 0) + laybyAt(CLIMB_LENGTH - d, -side), extra: (d, side) => plazaExtra(CLIMB_LENGTH - d, -side), at: d => {
  const { point, tangent, right } = climbFrame(CLIMB_LENGTH - d);
  return { point, tangent: tangent.negate(), right: right.negate() };
} };
/** Stretches with lower speeds. */
export const TOWNS = { sempah: [40, 1000], gohtong: [7130, 9230] };
const HALF = ROAD_WIDTH / 2;
/** Ground between the two ways that is too wide for one lamp to light both. */
export const OWN_LAMPS = 3;
const inTown = d => Object.values(TOWNS).some(([from, to]) => d >= from && d <= to);

/** Distance from a closed outline of [x, z] corners, 0 inside it. */
export function outlineDistance(outline, x, z) {
  let best = Infinity, inside = false;
  outline.forEach(([bx, bz], i) => {
    const [ax, az] = outline.at(i - 1), dx = bx - ax, dz = bz - az;
    if (az > z !== bz > z && x < dx * (z - az) / dz + ax) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  });
  return inside ? 0 : best;
}

/** Whether a place keeps 3 m from every mapped building and every building of towns.mjs. */
async function readBuildings(ground) {
  const outlines = [...(await readMap()).places, ...await townFootprints(ground)].map(({ outline }) => outline);
  const boxes = outlines.map(o => ({ o, x0: Math.min(...o.map(p => p[0])) - 3, x1: Math.max(...o.map(p => p[0])) + 3, z0: Math.min(...o.map(p => p[1])) - 3, z1: Math.max(...o.map(p => p[1])) + 3 }));
  return (x, z) => !boxes.some(({ o, x0, x1, z0, z1 }) => x > x0 && x < x1 && z > z0 && z < z1 && outlineDistance(o, x, z) < 3);
}

/** The highest cut in every 450 m of each side gets grid beams; the others get a low wall and a drain. */
function planGridZones(course) {
  const zones = [], WINDOW = 450, STEP = 10;
  for (const side of [LEFT, RIGHT]) for (let from = 60; from < CLIMB_LENGTH - 200; from += WINDOW) {
    const length = 90 + (from * 7 + (side + 1) * 31) % 80;
    let best = 0, start;
    for (let d = from; d + length <= from + WINDOW && d + length < CLIMB_LENGTH - 60; d += STEP) {
      if (inTown(d) || inTown(d + length)) continue;
      let sum = 0, n = 0;
      for (let at = d; at <= d + length; at += STEP, n++) { const p = beside(CLIMB, at, side * 34); sum += Math.min(18, course.ground.heightAt(p.x, p.z) - climbFrame(at).point.y); }
      if (sum / n > best) { best = sum / n; start = d; }
    }
    if (best > 11) zones.push({ side, from: start, to: start + length, rows: 4 + (from / WINDOW | 0) % 3 });
  }
  return zones;
}

/** Places along retaining walls that reach 3 m, in runs: the face from the concrete ledge down to the lower ground. */
function planWalls(course) {
  const walls = [], { heightAt } = course.ground;
  for (const side of [LEFT, RIGHT]) {
    let run = [];
    const finish = () => { if (run.length > 3 && run.some(node => node.top - node.ground >= 3)) walls.push(run); run = []; };
    for (let d = 20; d < CLIMB_LENGTH - 60; d += 2.4) {
      const { right, tangent } = climbFrame(d), out = right.multiplyScalar(side), edge = beside(CLIMB, d, side * HALF), p = beside(CLIMB, d, side * (LEDGE + 0.05));
      const top = climbSurfaceAt(d, edge.x, edge.z) - 0.05, foot = [0, 1.5].map(o => heightAt(p.x + out.x * o, p.z + out.z * o)), ground = Math.min(...foot);
      if (top - ground < 1.4 || !isClear(p, LEDGE - 0.1)) { finish(); continue; }
      if (run.length && p.clone().sub(run.at(-1).p).dot(tangent) < 1.2) continue;
      run.push({ d, side, p, out, top, ground });
    }
    finish();
  }
  return walls;
}

// The cable car station beside the highway, mapped as Sky Sentral, marks Awana.
const AWANA_STATION = { x: -99, z: 641 };

function planSigns(course, slopes, zones, taken, lamps, loopPlaces) {
  const up = signPlacer(course, CLIMB, slopes, taken, lamps), down = signPlacer(course, DOWN, slopes, taken, lamps);
  const line = Array.from({ length: Math.floor(CLIMB_LENGTH / 10) + 1 }, (_, i) => climbFrame(i * 10).point);
  const height = d => line[Math.max(0, Math.min(line.length - 1, Math.round(d / 10)))].y;
  const awana = line.reduce((best, p, i) => plan(p, AWANA_STATION) < plan(line[best], AWANA_STATION) ? i : best, 0) * 10, back = d => CLIMB_LENGTH - d;
  const to = (d, ...places) => places.map(([place, target]) => ({ place, distance: remaining(Math.abs(target - d)) })), ahead = (...places) => places.map(place => ({ place, direction: 'ahead' }));
  const gohtong = ['Gohtong Jaya', GOHTONG], sempah = ['Genting Sempah', 0], hotel = ['Awana', awana], resort = ['Genting Highlands', CLIMB_LENGTH + loopPlaces.grand], pagoda = ['Chin Swee', CLIMB_LENGTH + loopPlaces.pagoda];
  const board = (name, width, h) => [[name, width, h]], NAME = face => board(face, 4.6, 1.4), wide = { range: 240 };

  up.put({ name: 'townSempah', d: 105, panels: NAME('townSempah'), range: 80 });
  up.guide('upStart', 1050, to(1050, gohtong, hotel, resort), wide);
  up.guide('upMiddle', 4350, to(4350, gohtong, resort), wide);
  up.guide('upTown', 6850, to(6850, gohtong, hotel, resort), wide);
  up.put({ name: 'townGohtong', d: 7080, panels: NAME('townGohtong'), range: 160 });
  up.guide('upExit', 9000, to(9000, hotel, pagoda, resort), wide);
  up.guide('upAwana', awana - 250, ahead('Awana', 'Genting Highlands'), wide);
  up.guide('upTop', 12700, to(12700, pagoda, resort), wide);
  up.guide('forkUp', CLIMB_LENGTH - 130, ['Chin Swee', 'Genting Highlands'].map(place => ({ place, direction: forkTurn('climb', 'loopStart') })), { range: 60 });
  down.guide('downTop', back(12750), ahead('Gohtong Jaya', 'Genting Sempah', 'Kuala Lumpur'), wide);
  down.guide('downTown', back(9500), to(9500, gohtong, sempah), wide);
  down.put({ name: 'townGohtong', d: back(9290), panels: NAME('townGohtong'), range: 160 });
  down.guide('downExit', back(7060), ahead('Genting Sempah', 'Kuala Lumpur'), wide);
  down.guide('downMiddle', back(3900), to(3900, sempah), wide);
  down.put({ name: 'townSempah', d: back(1060), panels: NAME('townSempah'), range: 160 });
  down.guide('downEnd', back(420), ahead('Kuala Lumpur'), wide);

  up.put({ name: 'tollRates', d: TOLL.distance - 170, panels: board('tollRates', 2.4, 3), range: 60 });

  const MIST = -260;
  for (const [{ put }, road, uphill] of [[up, CLIMB, d => d], [down, DOWN, back]]) {
    const y = d => height(uphill(d)), grade = d => (y(d + 160) - y(d)) / 160;
    const spaced = (gap, first, test, place) => { for (let d = first, last = -Infinity; d < CLIMB_LENGTH - 80; d += 10) if (d - last >= gap && test(d)) { place(d); last = d; } };
    const sign = (name, d, panels, range = 80) => put({ name, d, panels, range });
    for (const [from, until] of Object.values(TOWNS)) {
      const [first, last] = [uphill(from), uphill(until)].sort((a, b) => a - b);
      if (first > 200) sign('limit50', first - 20, [ROUND('limit50')]);
      if (last < CLIMB_LENGTH - 300) sign('limit60', last + 40, [ROUND('limit60')]);
    }
    const bends = planBends(road), hairpins = putBendSigns(put, bends, 80), turning = d => bends.reduce((sum, b) => sum + (b.start > d && b.start < d + 260 ? b.angle : 0), 0);
    spaced(700, 200, d => hairpins.some(h => h.start - d > 100 && h.start - d <= 110), d => sign('limit40', d, [ROUND('limit40')], 40));
    spaced(1500, 200, d => grade(d) < -0.075, d => sign('descent', d, [DIAMOND('descent'), PLATE('lowGear')]));
    spaced(2600, 300, d => grade(d) > 0.095, d => sign('climb', d, [DIAMOND('climb'), PLATE('steepRoad')]));
    const cuts = zones.map(zone => Math.min(uphill(zone.from), uphill(zone.to)));
    spaced(1100, 120, d => cuts.some(cut => cut - d > 40 && cut - d <= 50), d => sign('rocks', d, [DIAMOND('rocks'), PLATE('rockFall')], 60));
    spaced(2200, 400, d => grade(d) < -0.05 && turning(d) > 150, d => sign('slippery', d, [DIAMOND('slippery'), PLATE('slipperyRoad')]));
    let first = true;
    spaced(1700, 80, d => y(d) > MIST, d => {
      if (first) sign('fogBoard', d, [['fogBoard', 3.4, 1.38]], 160); else sign('fog', d, [DIAMOND('fog'), PLATE('fogArea')]);
      first = false;
    });
    spaced(2700, 1300, d => turning(d) > 60 && !inTown(uphill(d)), d => sign('slowDown', d, [['slowDown', 3.4, 1.38]], 160));
  }
  const turned = down.signs.map(sign => ({ ...sign, d: back(sign.d), side: -sign.side, heading: -sign.heading }));
  return { signs: [...up.signs, ...turned], guides: { ...up.guides, ...down.guides }, dropped: up.dropped.union(down.dropped) };
}

/** planClimb(loop) -> { course, slopes, signs, guides, lamps, chevrons, railPosts, kilometrePosts, walls, zones }: where everything stands. `loop` is the plan of the loop. */
export async function planClimb(loop) {
  const open = await readBuildings(loop.course.ground), course = { ...loop.course, built: (x, z) => loop.course.built(x, z) || !open(x, z) };
  const zones = planGridZones(course).filter(({ side, from, to }) => side !== LEFT || to < PLAZA_REACH.from || from > PLAZA_REACH.to);
  // The cutting beside the real toll is the highest on the road.
  zones.push({ side: LEFT, from: TOLL.distance - 30, to: PLAZA_REACH.to + 10, rows: 6 });
  const limit = (side, d) => Math.max(0, ...zones.filter(zone => zone.side === side && d >= zone.from && d <= zone.to).map(zone => zone.rows));
  const slopes = planSlopes(course, CLIMB, { limit, free: (x, z) => !course.built(x, z) });
  const toll = climbFrame(TOLL.distance).point;
  for (const slope of slopes) slope.rock = slope.side === LEFT && slope.nodes.some(({ toe }) => Math.hypot(toe.x - toll.x, toe.z - toll.z) < 60);
  const kilometrePosts = planKilometrePosts(course, CLIMB, 0, 0, Math.floor(CLIMB_LENGTH / 1000), LEFT);
  // The toll has lamps of its own.
  const twins = planTwinLamps(CLIMB, WALL.from + 12, WALL.to, d => hasWall(d - 2) && hasWall(d + 2) && (d < PLAZA_REACH.from || d > PLAZA_REACH.to));
  // Where the ways lie apart each has lamps of its own, on its own wall and at its own height.
  const lamps = twins.flatMap(lamp => {
    // The lamp behind the guardhouse stands in the hedge on its island, as the real one does.
    if (lamp.d < ISLAND.to) return [{ ...lamp, p: lamp.p.clone().addScaledVector(lamp.twin.right, -bandAt(lamp.d) / 2) }];
    if (bandAt(lamp.d) < OWN_LAMPS) return [lamp];
    const p = lamp.p.clone().addScaledVector(lamp.twin.right, lowerWallAt(lamp.d));
    p.y -= dropAt(lamp.d);
    return [{ ...lamp, twin: { ...lamp.twin, arms: [1] } }, { d: lamp.d, p, twin: { ...lamp.twin, arms: [-1] } }];
  });
  const away = kilometrePosts.map(({ p }) => ({ p })), chevrons = planChevrons(course, CLIMB, { taken: away });
  // Half a step between the boards for drivers going up.
  const downwards = planChevrons(course, DOWN, { from: 25 + (CLIMB_LENGTH - 46) % 8, taken: [...away, ...chevrons], gap: 2.6 }).map(c => ({ ...c, d: CLIMB_LENGTH - c.d, heading: -1 }));
  const boards = [...chevrons.map(c => ({ ...c, heading: 1 })), ...downwards];
  const taken = [...lamps.map(({ p }) => ({ p, r: 2 })), ...boards.map(({ p }) => ({ p, r: 2.5 })), ...[...kilometrePosts, ...loop.signs, ...loop.chevrons, ...loop.kilometrePosts].map(({ p }) => ({ p, r: 3 }))];
  const { signs, guides, dropped } = planSigns(course, slopes, zones, taken, [...lamps, ...loop.lamps], loop.places);
  return { course, slopes, zones, lamps: lamps.filter(lamp => !dropped.has(lamp)), kilometrePosts, chevrons: boards, railPosts: planRailPosts('climb'), signs, guides, walls: planWalls(course) };
}

/** Ribs, beams and stained panels just in front of the plain retaining walls. */
function buildWalls(mesh, walls) {
  const TILE = 2;
  walls.forEach((run, seed) => {
    // Read from the lower road, left to right.
    const line = UP.clone().cross(run[0].out).dot(run.at(-1).p.clone().sub(run[0].p)) > 0 ? run : run.toReversed();
    const at = (node, y, depth) => node.p.clone().addScaledVector(node.out, depth).setY(y);
    for (let i = 0; i < line.length; i++) {
      const a = line[i], b = line[i + 1];
      if (b) {
        const top = [a.top - 0.02, b.top - 0.02], low = Math.min(a.ground, b.ground) - 0.4, rows = Math.ceil((Math.max(...top) - low) / TILE), half = i % 2 / 2;
        const strip = (y0, y1, depth, tile, color, part) => mesh.quad([at(a, top[0] - y1, depth), at(b, top[1] - y1, depth), at(b, top[1] - y0, depth), at(a, top[0] - y0, depth)], tile, color, part);
        for (let row = 0; row < rows; row++) {
          const tone = 0.84 + ((i * 5 + row * 3 + seed) % 5) * 0.035;
          strip(row * TILE, (row + 1) * TILE, 0.08, `wall${((i >> 1) + row) % 2}`, [tone, tone, tone], [half, 0, half + 0.5, 1]);
        }
        const face = (y0, y1, depth) => {
          strip(y0, y1, depth, 'beam', WHITE);
          mesh.quad([at(a, top[0] - y0, depth), at(b, top[1] - y0, depth), at(b, top[1] - y0, 0.02), at(a, top[0] - y0, 0.02)], 'beam', [0.95, 0.96, 0.92]);
          mesh.quad([at(b, top[1] - y1, depth), at(a, top[0] - y1, depth), at(a, top[0] - y1, 0.02), at(b, top[1] - y1, 0.02)], 'beam', [0.45, 0.46, 0.42]);
        };
        face(0, 0.4, 0.34);
        for (let y = 4; y < rows * TILE - 1; y += 4) face(y, y + 0.32, 0.24);
      }
      if (i % 2) continue;
      const across = UP.clone().cross(a.out);
      for (let y = 0.4; y < a.top - a.ground + 0.4; y += 3) mesh.box({ origin: a.p.clone().setY(a.top), x: across, z: a.out }, [-0.2, 0.2], [Math.max(-y - 3, a.ground - a.top - 0.4), -y], [0.05, 0.3], 'beamDown', WHITE, { skip: 'top bottom' });
    }
    for (const [node, flip] of [[line[0], false], [line.at(-1), true]]) {
      const corners = [at(node, node.ground - 0.4, 0), at(node, node.ground - 0.4, 0.34), at(node, node.top - 0.02, 0.34), at(node, node.top - 0.02, 0)];
      mesh.quad(flip ? [corners[1], corners[0], corners[3], corners[2]] : corners, 'concrete', [0.75, 0.76, 0.72]);
    }
  });
}

/** Boards painted in the toll's own picture. */
export const TOLL_BOARDS = ['tollRates'];

let planned;
/** Loop and climb planned together, once per process. */
export function planRoute(ground) {
  planned ??= planRoadside(ground).then(async loop => ({ loop, climb: await planClimb(loop) }));
  return planned;
}

/** buildRouteRoadside(ground) -> { material, meshes }: loop and climb around one texture, the input of build-world-cells.mjs. */
export async function buildRouteRoadside(ground) {
  const { loop, climb: whole } = await planRoute(ground);
  const climb = { ...whole, signs: whole.signs.filter(s => !TOLL_BOARDS.includes(s.name)) };
  const atlas = await createAtlas({ ...loop.guides, ...climb.guides }, [...climb.kilometrePosts, ...loop.kilometrePosts], [...new Set(climb.signs.flatMap(s => s.panels.map(p => p[0])))]);
  const walls = new Mesh(atlas.uv);
  buildWalls(walls, climb.walls);
  const own = [...buildMeshes(climb, atlas.uv), { name: 'Walls', ...walls.data() }].map(mesh => ({ ...mesh, name: `Climb${mesh.name}`, onRoad: mesh.name === 'Lamps' }));
  return { material: roadsideMaterial(atlas), meshes: [...buildMeshes(loop, atlas.uv), ...own], atlas };
}

/** Two meshes of what cars run into, as one. */
const together = (a, b) => Object.fromEntries(Object.entries(a).map(([name, own]) => [name, own.constructor.from([...own, ...Array.from(b[name], v => name === 'indices' ? v + a.positions.length / 3 : v)])]));

/** buildTollPlaza(ground) -> { material, meshes, solid, atlas }: the toll, and the Papan Suhu and the entrance at Genting Sempah, which need the same picture. Its meshes stand on the pavement; `solid` is what cars run into there, `tollSolid` the part of it at the toll. */
export async function buildTollPlaza(ground) {
  ground ??= await readGround();
  const { climb } = await planRoute(ground), atlas = await createTollAtlas(), { drawn, solid } = buildToll(atlas.uv), rates = new Mesh(atlas.uv), papan = buildPapanSuhu(atlas.uv, ground.heightAt), entrance = buildEntrance(atlas.uv, ground.heightAt);
  buildSigns(rates, climb.signs.filter(s => TOLL_BOARDS.includes(s.name)), climb.course);
  return { material: roadsideMaterial(atlas, 'Toll'), meshes: [{ name: 'Toll', onRoad: true, ...drawn }, { name: 'TollRates', ...rates.data() }, { name: 'PapanSuhu', onRoad: true, ...papan.drawn }, { name: 'Entrance', onRoad: true, ...entrance.drawn }], solid: together(together(solid, papan.solid), entrance.solid), tollSolid: solid, atlas };
}

/** plantStop(plan) -> (x, z) => whether no plant may stand there: ground too steep to hold one, a concrete slope, or the foot of a retaining wall. */
export function plantStop({ course, slopes, walls }) {
  const STEEP = 52, BIN = 24, bins = new Map();
  const add = (x, z, out, from, to) => {
    for (let i = Math.floor((x - 12) / BIN); i <= (x + 12) / BIN; i++) for (let j = Math.floor((z - 12) / BIN); j <= (z + 12) / BIN; j++) {
      const key = `${i}:${j}`;
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push({ x, z, out, from, to });
    }
  };
  for (const { nodes } of slopes) for (const { toe, out, rows } of nodes) add(toe.x, toe.z, out, -1.2, rows * GRID.run + 0.7);
  for (const { p, out } of walls.flat()) add(p.x, p.z, out, -1, 1.2);
  return (x, z) => course.ground.steepness(x, z) > STEEP || (bins.get(`${Math.floor(x / BIN)}:${Math.floor(z / BIN)}`) ?? []).some(o => {
    const dx = x - o.x, dz = z - o.z, back = dx * o.out.x + dz * o.out.z;
    return back > o.from && back < o.to && Math.abs(dx * o.out.z - dz * o.out.x) < GRID.width * 0.75;
  });
}
