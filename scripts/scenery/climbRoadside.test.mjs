// Run: node --experimental-strip-types --test scripts/scenery/climbRoadside.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { Ray, Vector3 } from 'three';
import { clearLegs, CLIMB_LENGTH, climbFrame, climbLegs, climbSurfaceAt, legClearance, outsideClimb } from '../../components/game/environment/climb.ts';
import { drawnEdge, SLOPES } from '../../components/game/environment/roadsideTable.ts';
import { ROUTE_LENGTH, routeFrame } from '../../components/game/environment/route.ts';
import { isRoadsidePosition, nearestLoopPoint, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadFrame } from '../../components/game/environment/track.ts';
import { downAt, hasWall, lowerWallAt, MEDIAN_HALF, PLAZA_REACH, plazaExtra, WALL } from '../../components/game/environment/toll.ts';
import { ISLAND } from '../climb/entrance.mjs';
import { WALL_FOOT } from '../climb/ground.mjs';
import { buildRoads, edgeRuns, LEDGE, wallTypeAt } from '../climb/road.mjs';
import { readSite } from '../climb/site.mjs';
import { UNDERPASS, underpassAt } from '../climb/underpass.mjs';
import { buildRouteRoadside, buildTollPlaza, CLIMB, DOWN, outlineDistance, planRoute, plantStop, TOLL_BOARDS } from './climbRoadside.mjs';
import { LEFT, LOOP, planBends, planSlopes, RIGHT } from './roadside.mjs';
import { drawGuide } from './signs.mjs';

const { loop, climb } = await planRoute(), source = await buildRouteRoadside(), toll = await buildTollPlaza(), { atlas } = source, { uv, height } = atlas;
const { course, signs, slopes, chevrons, lamps, railPosts, kilometrePosts, walls } = climb;
const allSlopes = [...loop.slopes, ...climb.slopes];
const own = source.meshes.filter(m => m.name.startsWith('Climb')), meshOf = name => own.find(m => m.name === `Climb${name}`);
/** With the turf, which is drawn like the ground. */
const everything = source.meshes.flatMap(mesh => mesh.turf ? [mesh, { name: mesh.name, ...mesh.turf }] : [mesh]);
const UP = new Vector3(0, 1, 0), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const vertex = (mesh, i) => new Vector3().fromArray(mesh.positions, i * 3);
function* triangles(mesh) {
  for (let i = 0; i < mesh.indices.length; i += 3) yield [0, 1, 2].map(k => mesh.indices[i + k]);
}

test('loop and climb share one material and one picture', async () => {
  const picture = await sharp(source.material.texture).metadata();
  assert.equal(source.material.name, 'Roadside');
  assert.deepEqual([picture.width, picture.height], [2048, height]);
  assert.ok(height <= 3072);
  for (const { name, positions, normals, indices } of everything) assert.ok(normals.length === positions.length && positions.every(Number.isFinite) && normals.every(Number.isFinite) && indices.every(i => i < positions.length / 3), name);
  for (const { name, positions, normals, uvs, colors, indices } of source.meshes) {
    const count = positions.length / 3;
    assert.deepEqual([normals.length, uvs.length, colors.length], [count * 3, count * 2, count * 3], name);
    for (const values of [positions, normals, uvs, colors]) assert.ok(values.every(Number.isFinite), name);
    assert.ok(uvs.every(v => v >= 0 && v <= 1) && colors.every(v => v >= 0 && v <= 1), name);
    assert.ok(indices.length > 0 && indices.every(i => i < count), name);
  }
});

test('nothing stands or hangs within 0.4 m of either pavement', () => {
  for (const mesh of everything) {
    let bad = 0, first;
    // The lamps on the dividing wall have a test of their own, turf and paving one in edges.test.mjs, and the dividers one in dividers.test.mjs.
    if (!['ClimbLamps', 'EdgeGround', 'Dividers'].includes(mesh.name)) for (const t of triangles(mesh)) {
      const p = t.map(i => vertex(mesh, i));
      p.push(p[0].clone().lerp(p[1], 0.5), p[1].clone().lerp(p[2], 0.5), p[2].clone().lerp(p[0], 0.5));
      if (p.some(q => outsideClimb(q.x, q.z) < 0.4 || !isRoadsidePosition(q, ROAD_WIDTH / 2 + 0.4))) { bad++; first ??= p[0].toArray(); }
    }
    assert.equal(bad, 0, `${mesh.name}: ${bad}, first at ${first}`);
  }
});

test('signs face their traffic from its left side and are not buried', () => {
  assert.ok(signs.filter(s => s.heading > 0).length > 30 && signs.filter(s => s.heading < 0).length > 25);
  for (const { name, d, side, heading, p, normal, across, height: tall, bottom } of signs) {
    const { tangent, right, point } = climbFrame(d);
    assert.ok(normal.dot(tangent.setY(0).normalize()) * heading < -0.95, `${name} at ${d} faces oncoming traffic`);
    assert.equal(Math.sign(p.clone().sub(point).dot(right)), side, name);
    assert.equal(side, heading === 1 ? LEFT : RIGHT, name);
    assert.ok(across.clone().cross(UP).dot(normal) > 0.99, name);
    assert.ok(course.top(p.x, p.z) < p.y + bottom - 0.9 && tall > 0.5, `${name} is not buried`);
    assert.ok(!course.built(p.x, p.z), `${name} stands in a building`);
  }
  const all = [...signs, ...loop.signs];
  for (let i = 0; i < signs.length; i++) for (const other of all.slice(i + 1)) assert.ok(flat(signs[i].p, other.p) > 3, `${signs[i].name} ${other.name}`);
});

test('guide signs give the real distance along the road', () => {
  const targets = { 'Gohtong Jaya': 8400, 'Genting Sempah': 0, 'Genting Highlands': CLIMB_LENGTH + loop.places.grand, 'Chin Swee': CLIMB_LENGTH + loop.places.pagoda };
  let checked = 0;
  for (const { name, d } of signs) for (const { place, distance } of climb.guides[name] ?? []) {
    if (!distance || !(place in targets)) continue;
    const metres = parseFloat(distance) * (distance.endsWith('km') ? 1000 : 1);
    assert.ok(Math.abs(metres - Math.abs(targets[place] - d)) <= 450, `${name}: ${place} ${distance}`);
    checked++;
  }
  assert.ok(checked >= 10);
  const places = Object.values(climb.guides).flat().map(row => row.place);
  for (const place of ['Genting Sempah', 'Gohtong Jaya', 'Awana', 'Genting Highlands', 'Chin Swee', 'Kuala Lumpur']) assert.ok(places.includes(place), place);
  for (const face of ['lowGear', 'fogArea', 'rockFall', 'steepRoad', 'limit50', 'townSempah', 'townGohtong']) assert.ok(signs.some(s => s.panels.some(p => p[0] === face)), face);
});

test('no lettering is mirrored or upside down', () => {
  const tiles = Object.entries(uv).filter(([name]) => signs.some(s => s.panels.some(p => p[0] === name)) || /^km\d/.test(name));
  let checked = 0;
  for (const mesh of [meshOf('Signs'), meshOf('KilometrePosts')]) for (const t of triangles(mesh)) {
    const [a, b, c] = t.map(i => vertex(mesh, i)), [ta, tb, tc] = t.map(i => [mesh.uvs[i * 2], mesh.uvs[i * 2 + 1]]);
    const u = (ta[0] + tb[0] + tc[0]) / 3, v = (ta[1] + tb[1] + tc[1]) / 3;
    if (!tiles.some(([, r]) => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1)) continue;
    const e1 = b.clone().sub(a), e2 = c.clone().sub(a), across = UP.clone().cross(e1.clone().cross(e2).normalize());
    const [u1, v1, u2, v2] = [tb[0] - ta[0], tb[1] - ta[1], tc[0] - ta[0], tc[1] - ta[1]], area = u1 * v2 - u2 * v1;
    assert.ok(e1.clone().multiplyScalar(v2).addScaledVector(e2, -v1).divideScalar(area).dot(across) > 0);
    assert.ok(e2.clone().multiplyScalar(u1).addScaledVector(e1, -u2).divideScalar(area).y < 0);
    checked++;
  }
  assert.ok(checked > signs.length * 2);
});

test('chevrons stand outside each bend and point its way for both directions', () => {
  const { u0, u1, v0, v1 } = uv.chevron, mesh = meshOf('Chevrons'), fronts = [];
  for (let i = 0; i < mesh.positions.length / 3; i += 4) {
    const u = [0, 1, 2, 3].map(k => mesh.uvs[(i + k) * 2]), v = mesh.uvs[i * 2 + 1];
    if (Math.min(...u) >= u0 - 1e-6 && Math.max(...u) <= u1 + 1e-6 && v >= v0 - 1e-6 && v <= v1 + 1e-6) fronts.push(u[1] > u[0] ? RIGHT : LEFT);
  }
  assert.deepEqual(fronts, chevrons.map(c => c.turn));
  for (const heading of [1, -1]) assert.ok(chevrons.filter(c => c.heading === heading).length > 150);
  for (const { d, p, turn, heading, normal } of chevrons) {
    const { point, right } = climbFrame(d), bend = climbFrame(d - 10).tangent.cross(climbFrame(d + 10).tangent).y;
    assert.equal(Math.sign(bend) * heading, turn, `turn at ${d}`);
    assert.equal(Math.sign(p.clone().sub(point).dot(right)), -Math.sign(bend), `outside of the bend at ${d}`);
    assert.ok(normal.dot(climbFrame(d - 14 * heading).point.sub(p)) > 0, `faces traffic at ${d}`);
  }
});

test('kilometre posts stand exactly every 1000 m from Sempah round the loop', () => {
  const posts = [...kilometrePosts, ...loop.kilometrePosts];
  assert.deepEqual(posts.map(p => p.km), Array.from({ length: Math.floor(ROUTE_LENGTH / 1000) + 1 }, (_, km) => km));
  for (const { km, p, normal } of posts) {
    const { point, right, tangent } = routeFrame(km * 1000), offset = p.clone().sub(point).setY(0);
    assert.ok(Math.abs(offset.dot(tangent.setY(0).normalize())) < 1e-3, `post ${km} is ${offset.dot(tangent)} m off`);
    // On the climb they stand on the left, beside the drivers they face: the right edge belongs to the way down.
    const climb = km && km * 1000 < CLIMB_LENGTH, behind = (climb ? 1 : -1) * offset.dot(right) - RAIL_OFFSET - (climb ? plazaExtra(km * 1000, LEFT) : 0);
    assert.ok(km ? behind > 0.5 && behind < 1 : behind > 10, `post ${km} is ${behind} m behind the rail`);
    assert.ok(normal.dot(tangent) < -0.9, `post ${km} faces traffic`);
    assert.ok(uv[`km${km}`]);
  }
});

test('warnings stand well before their bend, also beside lay-bys', () => {
  for (const [road, heading] of [[CLIMB, 1], [DOWN, -1]]) {
    const bends = planBends(road).map(b => ({ ...b, at: heading > 0 ? b.start : CLIMB_LENGTH - b.start }));
    const own = signs.filter(s => /^(bend|hairpin|winding)/.test(s.name) && (s.heading ?? 1) * heading > 0);
    assert.ok(own.length > 5, `${own.length} warnings`);
    for (const { name, d } of own) {
      // Only the bend it names: winding roads and bends too gentle for a warning lie between.
      const named = bends.filter(b => b.side === (name.endsWith('Left') ? LEFT : RIGHT) && (name.startsWith('winding') || b.angle > 42));
      const next = Math.min(...named.map(({ at }) => heading * (at - d)).filter(gap => gap > -5));
      assert.ok(next > 20, `${name} at ${d} stands ${next} m before its bend`);
    }
  }
});

test('everything reaches into the ground or the concrete edge', () => {
  const low = (mesh, p, radius) => {
    let y = Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) if (Math.hypot(mesh.positions[i] - p.x, mesh.positions[i + 2] - p.z) < radius) y = Math.min(y, mesh.positions[i + 1]);
    return y;
  };
  for (const { name, d, p, width, across } of signs) for (const s of width > 2.5 ? [-1, 1] : [0]) {
    const foot = p.clone().addScaledVector(across, s * width * 0.34);
    assert.ok(low(TOLL_BOARDS.includes(name) ? toll.meshes[1] : meshOf('Signs'), foot, 0.4) < course.bottom(foot.x, foot.z), `${name} at ${d}`);
  }
  const carried = p => { const [leg] = clearLegs(p.x, p.z, 16); return legClearance(leg, p.x, p.z) < ROAD_WIDTH / 2 + 1.2 ? climbSurfaceAt(leg.distance, p.x, p.z) - 0.05 : course.bottom(p.x, p.z); };
  for (const { p, d } of chevrons) assert.ok(low(meshOf('Chevrons'), p, 0.3) < carried(p), `chevron ${d}`);
  for (const { p, km } of kilometrePosts) assert.ok(low(meshOf('KilometrePosts'), p, 0.7) < course.bottom(p.x, p.z), `post ${km}`);
});

test('rail posts follow the rail on both sides and round the lower end', () => {
  assert.ok(railPosts.filter(p => !p.d).length > 8);
  for (const { d, p } of railPosts) if (d) {
    const [leg] = climbLegs(p.x, p.z, 64);
    // Where two edges meet, the rail runs round the corner between them.
    const away = Math.min(legClearance(leg, p.x, p.z), nearestLoopPoint(p.x, p.z).away);
    if (d > CLIMB_LENGTH - 60 && away > RAIL_OFFSET + 0.35) continue;
    assert.ok(Math.abs(away - RAIL_OFFSET) < 0.35, `post at ${d} is ${leg.away} m out`);
    assert.ok(Math.abs(p.y - climbSurfaceAt(leg.distance, p.x, p.z)) < 0.35, `height at ${d}`);
  }
  const steel = edgeRuns(course.ground).filter(({ type, road }) => type === 'rail' && road === 'climb').map(({ side, places }) => [side, ...[places[0].d, places.at(-1).d].sort((a, b) => a - b)]);
  for (const side of [LEFT, RIGHT]) for (let d = 0, from; d <= CLIMB_LENGTH; d++) {
    const today = d < CLIMB_LENGTH && drawnEdge(d, side) === 'today';
    if (today) from ??= d; else if (from !== undefined) { steel.push([side, from, d]); from = undefined; }
  }
  assert.ok(steel.length > 15, `${steel.length}`);
  for (const [side, from, to] of steel) {
    const along = [from, ...railPosts.filter(p => p.d >= from && p.d <= to && p.side === side).map(p => p.d).sort((a, b) => a - b), to];
    // A hedge stands in the rail's place before the lawn at Genting Sempah.
    along.slice(1).forEach((d, i) => assert.ok(d - along[i] < 30 || d > CLIMB_LENGTH - 130 || side === LEFT && along[i] > 55 && d < 106, `no post from ${along[i]} to ${d}, side ${side}`));
  }
});

test('every rail post touches the rail that is drawn', () => {
  const { positions } = buildRoads(course.ground).Rail, bins = new Map(), key = (x, z) => `${Math.floor(x / 4)}:${Math.floor(z / 4)}`;
  for (let i = 0; i < positions.length; i += 3) { const k = key(positions[i], positions[i + 2]); if (!bins.has(k)) bins.set(k, []); bins.get(k).push([positions[i], positions[i + 1], positions[i + 2]]); }
  const posts = [...railPosts, ...loop.railPosts];
  const long = edgeRuns(course.ground).filter(({ type }) => type === 'rail').reduce((sum, { places }) => sum + places.slice(1).reduce((all, p, i) => all + Math.hypot(p.x - places[i].x, p.z - places[i].z), 0), 0);
  assert.ok(long > 5000 && posts.length > long / 9, `${posts.length} posts on ${long} m and more`);
  for (const { p, out } of posts) {
    const near = [-1, 0, 1].flatMap(a => [-1, 0, 1].flatMap(b => bins.get(key(p.x + a * 4, p.z + b * 4)) ?? [])).filter(([x, , z]) => Math.hypot(x - p.x, z - p.z) < 3);
    assert.ok(near.some(([x, y, z]) => Math.abs((x - p.x) * out.x + (z - p.z) * out.z) < 0.12 && Math.abs(y - p.y - 0.6) < 0.5), `post at ${p.toArray()}`);
  }
});

test('signs, lamps and chevrons stand 1 to 2 m behind the rail', () => {
  for (const [name, { signs, lamps, chevrons }, frame] of [['climb', climb, climbFrame], ['loop', loop, d => roadFrame(d / ROAD_LENGTH)]]) {
    const behind = ({ d, p }) => { const { point, right } = frame(d); const across = p.clone().sub(point).dot(right); return Math.abs(across) - RAIL_OFFSET - (name === 'climb' ? plazaExtra(d, Math.sign(across)) : 0); };
    for (const sign of signs) {
      const post = behind(sign) - (sign.width > 2.5 ? sign.width * 0.34 : 0);
      assert.ok(post > 0.95 && post < 2, `${name}: ${sign.name} at ${sign.d}, ${post} m`);
      assert.ok(behind(sign) - sign.width / 2 > 0.3, `${name}: ${sign.name} at ${sign.d} reaches over the rail`);
    }
    if (name === 'loop') for (const lamp of lamps.filter(lamp => !lamp.road)) assert.ok(Math.abs(behind(lamp) - 1.05) < 0.01, `${name}: lamp at ${lamp.d}`);
    // On a deep drop a chevron stands on the concrete ledge instead.
    for (const c of chevrons) assert.ok(c.foot === undefined ? behind(c) > 1 && behind(c) < 2 : behind(c) > 0.2 && behind(c) + RAIL_OFFSET < LEDGE, `${name}: chevron at ${c.d}`);
  }
});

test('walls begin right behind the drain, and rock no nearer to the road', () => {
  for (const [name, { slopes }, frame] of [['climb', climb, climbFrame], ['loop', loop, d => roadFrame(d / ROAD_LENGTH)]]) {
    const places = slopes.flatMap(({ side, nodes }) => nodes.map(({ d, toe, face }) => ({ face, away: toe.clone().sub(frame(d).point).dot(frame(d).right) * side - (name === 'climb' ? plazaExtra(d, side) : 0) })));
    const nearest = Math.min(...places.map(p => p.away)), away = places.filter(p => p.face !== 'rock').map(p => p.away);
    assert.ok(nearest > WALL_FOOT - 0.05, `${name}: ${nearest}`);
    assert.ok(away.filter(v => v < WALL_FOOT + 0.3).length > away.length / 3, `${name}: ${away.filter(v => v < WALL_FOOT + 0.3).length} of ${away.length}`);
  }
});

test('no lamp post crosses a sign as its drivers come closer', () => {
  const all = [...lamps, ...loop.lamps], bad = [];
  for (const [road, { signs }, frame, length] of [['climb', climb, climbFrame, CLIMB_LENGTH], ['loop', loop, d => roadFrame(((d + ROAD_LENGTH) % ROAD_LENGTH) / ROAD_LENGTH), Infinity]]) for (const { name, d, heading, p, normal, across, width } of signs) {
    const near = all.filter(lamp => flat(lamp.p, p) < 90);
    let hidden;
    for (let away = 15; away <= 70; away += 2.5) for (const lane of [-1.75, 0, 1.75]) {
      const from = d - heading * away;
      if (from < 0 && length !== Infinity || from > length) continue;
      const { point, right } = frame(from), eye = point.addScaledVector(right, lane + (road === 'climb' ? (heading > 0 ? CLIMB.split(from) : downAt(from)) : 0));
      for (let k = -4; k <= 4; k++) {
        const text = p.clone().addScaledVector(across, k / 8 * width), dx = text.x - eye.x, dz = text.z - eye.z, reach = Math.hypot(dx, dz);
        // From behind or along its face nobody reads a sign.
        if (-(dx * normal.x + dz * normal.z) < reach * 0.2) continue;
        for (const { p: lamp } of near) {
          const along = ((lamp.x - eye.x) * dx + (lamp.z - eye.z) * dz) / reach, aside = Math.abs((lamp.x - eye.x) * dz - (lamp.z - eye.z) * dx) / reach;
          if (along > 0 && along < reach - 0.2 && aside < 0.12) hidden ??= `${road}: ${name} at ${d.toFixed(0)} from ${away} m`;
        }
      }
    }
    if (hidden) bad.push(hidden);
  }
  assert.deepEqual(bad, []);
});

test('cut slopes run into the ground at both ends and have no upright earth faces', () => {
  for (const [name, part] of [['Slopes', loop], ['ClimbSlopes', climb]]) {
    const { turf, ...mesh } = source.meshes.find(m => m.name === name);
    let upright = 0;
    assert.ok(turf.indices.length > 300, name);
    for (const [a] of triangles(turf)) if (turf.normals[a * 3 + 1] < 0.2) upright++;
    assert.equal(upright, 0, `${name}: ${upright} upright faces of turf`);
    for (const { nodes } of part.slopes) for (const { d, toe, out } of [nodes[0], nodes.at(-1)]) {
      let over = -Infinity;
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const dx = mesh.positions[i] - toe.x, dz = mesh.positions[i + 2] - toe.z;
        if (Math.abs(dx * out.z - dz * out.x) > 0.02 || dx * out.x + dz * out.z < -1 || Math.hypot(dx, dz) > 30) continue;
        over = Math.max(over, mesh.positions[i + 1] - course.top(mesh.positions[i], mesh.positions[i + 2]));
      }
      assert.ok(over < 0.06, `${name}: the end at ${d.toFixed(0)} stands ${over.toFixed(2)} m high`);
    }
  }
});

test('twin lamps stand on the dividing wall all the way, the first on the island before it, with their arms high over both ways', () => {
  assert.ok(lamps.length > 0.9 * (WALL.to - WALL.from - (PLAZA_REACH.to - PLAZA_REACH.from)) / 55, `${lamps.length}`);
  for (const { d } of lamps) assert.ok(hasWall(d) && (d < PLAZA_REACH.from || d > PLAZA_REACH.to), `${d}`);
  const mesh = meshOf('Lamps');
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    const { x, y, z } = vertex(mesh, i), [leg] = clearLegs(x, z, 16), { point, right } = climbFrame(leg.distance), wall = (x - point.x) * right.x + (z - point.z) * right.z, up = y - climbSurfaceAt(leg.distance, x, z);
    if (up < 5 && leg.distance < ISLAND.to) assert.ok(up > 0.3 && Math.abs(wall - lowerWallAt(leg.distance) / 2) < MEDIAN_HALF, `${up} m above the road at ${leg.distance}`);
    // On a strip and a rail the pole goes down to the kerb or to a footing.
    else if (up < 5) assert.ok(up > (['strip', 'rail'].includes(wallTypeAt(leg.distance, Math.abs(wall) < MEDIAN_HALF ? 'up' : 'down')) ? 0.1 : 0.3) && Math.min(Math.abs(wall), Math.abs(wall - lowerWallAt(leg.distance))) < MEDIAN_HALF, `${up} m above the road at ${leg.distance}`);
  }
});

test('cut slopes start below ground, end in the hill and carry a drain in front', () => {
  const nodes = slopes.flatMap(s => s.nodes);
  for (const { d, toe, out, base, fill, ground } of nodes) {
    assert.ok(base < ground + 1.2, `foot near ground at ${d}: ${base - ground}`);
    const [x, y] = fill.at(-1), end = toe.clone().addScaledVector(out, x), over = y - course.top(end.x, end.z);
    assert.ok(over < 0.6, `joins the hill at ${d}: ${over}`);
    assert.ok(!course.built(toe.x, toe.z));
  }
});

test('relief covers the tall wall between the stacked legs', () => {
  const nodes = walls.flat();
  assert.ok(Math.max(...nodes.map(n => n.top - n.ground)) > 25);
  const mesh = meshOf('Walls');
  for (let i = 0; i < mesh.positions.length; i += 3) assert.ok(outsideClimb(mesh.positions[i], mesh.positions[i + 2]) > 1.1, 'behind the rail');
});

test('no ground beside the climb is steeper than about 60 degrees unless concrete covers it', () => {
  const { heightAt } = course.ground, STEP = 6, seen = new Set(), nodes = slopes.flatMap(slope => slope.nodes);
  // Behind the edge of a road above, its retaining wall hides the ground.
  const covered = (x, z) => outsideClimb(x, z) < 1.3 || underpassAt(x, z).away < UNDERPASS.top || nodes.some(({ toe, out, rows, fill }) => {
    const dx = x - toe.x, dz = z - toe.z, back = dx * out.x + dz * out.z;
    return rows > 0 && back > -0.5 && back < fill[0][0] && Math.abs(dx * out.z - dz * out.x) < 1.5;
  });
  const bad = [];
  for (let d = 0; d < CLIMB_LENGTH; d += 5) {
    const { point } = climbFrame(d);
    for (let i = Math.floor((point.x - 45) / STEP); i * STEP < point.x + 45; i++) for (let j = Math.floor((point.z - 45) / STEP); j * STEP < point.z + 45; j++) for (const upper of [0, 1]) {
      const key = `${i}:${j}:${upper}`, x = i * STEP, z = j * STEP, cx = x + (upper ? 4 : 2), cz = z + (upper ? 4 : 2);
      if (seen.has(key) || Math.hypot(cx - point.x, cz - point.z) > 45) continue;
      seen.add(key);
      const [a, b, c, e] = [heightAt(x, z), heightAt(x + STEP, z), heightAt(x, z + STEP), heightAt(x + STEP, z + STEP)];
      const slope = Math.atan((upper ? Math.hypot(e - c, e - b) : Math.hypot(b - a, c - a)) / STEP) * 180 / Math.PI;
      if (slope > 61 && !covered(cx, cz)) bad.push(`${slope.toFixed(0)} degrees at ${d} m, ${cx}, ${cz}`);
    }
  }
  assert.ok(seen.size > 40000);
  assert.equal(bad.length, 0, `${bad.length} triangles, first ${bad[0]}`);
});

test('one unbroken wall carries the upper of the stacked legs', () => {
  const run = walls.find(nodes => nodes[0].side === LEFT && nodes.some(n => n.d > 11190 && n.d < 11210));
  assert.ok(run && run[0].d < 11145 && run.at(-1).d > 11270, `${run?.[0].d} to ${run?.at(-1).d}`);
});

test('no raised beams are left, and anchored faces stand at the two real places', () => {
  for (const tile of ['cell0', 'cell1', 'cell2', 'cell3']) assert.equal(atlas.uv[tile], undefined);
  for (const tile of ['leaves', 'rubble', 'rock']) assert.ok(atlas.uv[tile], tile);
  const nodes = allSlopes.flatMap(s => s.nodes), anchored = nodes.filter(n => n.face === 'anchored').map(n => n.route);
  assert.ok(anchored.every(d => d >= 2895 && d <= 3045 || d >= 20095 && d <= 20205));
  assert.ok(anchored.some(d => d < 3045) && anchored.some(d => d > 20095));
  assert.ok(nodes.every(n => n.rows === 0 || n.face === 'anchored'));
});

test('every rock, tall and anchored row is built over at least 70% of its length', () => {
  // Where the ground behind the foot falls, or rises steeply only beyond 30 m, there is no rock to show: a low wall takes its place.
  const SHORT = { 20960: 'the land drops 4 to 20 m on most of it', 14600: 'past KM 14.71 it climbs at less than 40 degrees and then falls' };
  for (const { from, to, side, type } of SLOPES.filter(row => row.type !== 'bank')) {
    const nodes = allSlopes.filter(s => s.side === side).flatMap(s => s.nodes), share = faces => {
      let hit = 0, all = 0;
      for (let at = from + 1; at < to; at += 2, all++) if (nodes.some(n => faces.includes(n.face) && Math.abs(n.route - at) < 2)) hit++;
      return hit / all;
    };
    const own = share([type]), any = share([type, 'low']);
    assert.ok(any >= 0.7, `${type} ${from} to ${to}: a slope on ${(any * 100).toFixed(0)}%`);
    assert.ok(own >= 0.7 || SHORT[from], `${type} ${from} to ${to}: ${(own * 100).toFixed(0)}%`);
  }
});

test('the climb carries slopes only where the table has a row', () => {
  for (const { side, nodes } of slopes) for (const { route } of nodes) assert.ok(SLOPES.some(r => r.type !== 'bank' && r.side === side && route >= r.from && route < r.to), `${route}`);
});

test('no ground shows through any rock face, its foot lies in the ground, and none is higher than 12 m', () => {
  const { rock } = uv, bins = new Map(), SIZE = 2;
  for (const name of ['Slopes', 'ClimbSlopes']) {
    const mesh = source.meshes.find(m => m.name === name);
    for (const t of triangles(mesh)) {
      if (!t.every(i => mesh.uvs[i * 2] >= rock.u0 - 1e-6 && mesh.uvs[i * 2] <= rock.u1 + 1e-6 && mesh.uvs[i * 2 + 1] >= rock.v0 - 1e-6 && mesh.uvs[i * 2 + 1] <= rock.v1 + 1e-6)) continue;
      const p = t.map(i => vertex(mesh, i)), [x0, x1, z0, z1] = ['x', 'z'].flatMap(k => [Math.min, Math.max].map(f => Math.floor(f(...p.map(q => q[k])) / SIZE)));
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const key = `${i}:${j}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(p); }
    }
  }
  /** Height of the rock over a place, -Infinity where there is none. */
  const rockAt = (x, z) => (bins.get(`${Math.floor(x / SIZE)}:${Math.floor(z / SIZE)}`) ?? []).reduce((best, [a, b, c]) => {
    const area = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z), u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / area, v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / area;
    return Math.min(u, v, 1 - u - v) < -1e-4 ? best : Math.max(best, a.y * u + b.y * v + c.y * (1 - u - v));
  }, -Infinity);
  const bad = [], faces = allSlopes.filter(s => s.nodes[0].face === 'rock');
  assert.ok(faces.length >= 8);
  for (const { nodes } of faces) {
    let shown = -Infinity, foot = -Infinity, high = 0;
    nodes.slice(1).forEach((b, i) => {
      const a = nodes[i], along = flat(a.toe, b.toe);
      for (let m = 0; m < along; m += 0.25) {
        if (!i && m < 0.5 || i === nodes.length - 2 && along - m < 0.5) continue;
        const s = m / along, place = x => a.toe.clone().addScaledVector(a.out, x).lerp(b.toe.clone().addScaledVector(b.out, x), s), end = a.cover + (b.cover - a.cover) * s, ground = p => course.top(p.x, p.z);
        for (let x = 0.5; x <= end - 0.5; x += 0.2) { const p = place(x), top = rockAt(p.x, p.z); shown = Math.max(shown, ground(p) - top); high = Math.max(high, top - ground(place(0))); }
        const p = place(-0.49);
        foot = Math.max(foot, rockAt(p.x, p.z) - ground(p));
      }
    });
    if (shown > 0.02 || foot > 0 || high > 12) bad.push(`${nodes[0].route.toFixed(0)}: ground ${shown.toFixed(2)} m above the rock, foot ${foot.toFixed(2)} m above the ground, ${high.toFixed(1)} m high`);
  }
  assert.deepEqual(bad, []);
});

test('turf behind the walls and faces of a slope never hangs in the air where the picture of the roadside is not drawn', () => {
  // Far away only turf and the plain cores are left. From the road, a level line that ends below the turf has to meet a core.
  const { positions, indices } = source.flat, SIZE = 4, bins = new Map(), nodes = allSlopes.filter(s => !s.facets).flatMap(s => s.nodes), key = (x, z) => `${Math.floor(x / SIZE)}:${Math.floor(z / SIZE)}`;
  const near = ({ x, z }, size = 1) => Array.from({ length: (2 * size + 1) ** 2 }, (_, i) => bins.get(key(x + (i % (2 * size + 1) - size) * SIZE, z + (Math.floor(i / (2 * size + 1)) - size) * SIZE)) ?? []).flat();
  for (let i = 0; i < indices.length; i += 3) {
    const t = [0, 1, 2].map(k => new Vector3().fromArray(positions, indices[i + k] * 3)), middle = t[0].clone().add(t[1]).add(t[2]).divideScalar(3), name = key(middle.x, middle.z);
    if (!bins.has(name)) bins.set(name, []);
    bins.get(name).push(t);
  }
  const ray = new Ray(), hit = new Vector3(), bad = [], seen = {};
  for (const name of ['Slopes', 'ClimbSlopes']) {
    const { turf } = source.meshes.find(m => m.name === name), corners = new Map(Array.from({ length: turf.positions.length / 3 }, (_, i) => { const p = vertex(turf, i); return [p.toArray().map(v => v.toFixed(3)).join(), p]; }));
    for (const p of corners.values()) {
      if (p.y - course.top(p.x, p.z) <= 0.5) continue;
      const node = nodes.reduce((best, n) => flat(n.toe, p) < flat(best.toe, p) ? n : best), back = (p.x - node.toe.x) * node.out.x + (p.z - node.toe.z) * node.out.z;
      // The front edges: behind the lower wall, and where a fill begins.
      const front = [node.fill[0], ...node.face === 'tall' ? [[0.23, p.y]] : []].some(([x, y]) => Math.abs(back - x) < 0.12 && Math.abs(p.y - y) < 0.5);
      if (!front) continue;
      seen[node.face] = (seen[node.face] ?? 0) + 1;
      const foot = Math.max(course.top(p.x - node.out.x * (back + 0.2), p.z - node.out.z * (back + 0.2)), p.y - 30);
      for (let y = p.y - 0.15; y > foot + 0.1; y -= 0.4) {
        // A centimetre to either side too, because the line of a node runs right along the seam between two pieces.
        const met = [0, 0.01, -0.01].some(aside => {
          ray.set(new Vector3(p.x - node.out.x * (back + 1.5) + node.out.z * aside, y, p.z - node.out.z * (back + 1.5) - node.out.x * aside), node.out.clone().setY(0).normalize());
          return near(p, 2).some(t => ray.intersectTriangle(...t, false, hit) && hit.distanceTo(ray.origin) < back + 1.55);
        });
        if (!met) { bad.push(`${node.face} at ${node.route.toFixed(0)}: nothing ${(p.y - y).toFixed(2)} m below the turf`); break; }
      }
    }
  }
  assert.ok(seen.tall > 100 && seen.anchored > 50, JSON.stringify(seen));
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} of ${JSON.stringify(seen)}`);
});

test('a tall slope is one closed wall where the ground at its foot lies far below the road', () => {
  const nodes = planSlopes(loop.course, LOOP, { typeAt: () => 'tall' }).flatMap(s => s.nodes), low = nodes.filter(n => n.base < n.road - 1);
  assert.ok(low.length > 20 && nodes.length > low.length);
  for (const n of nodes) assert.equal(n.steps, n.base < n.road - 1 ? 1 : 2);
});

test('plants keep off steep ground, walls and concrete slopes', () => {
  const stop = plantStop(climb), { steepness } = course.ground;
  for (const { nodes } of slopes) for (const { toe, out, cover } of nodes) for (const x of [0.1, cover / 2, cover]) assert.ok(stop(toe.x + out.x * x, toe.z + out.z * x));
  for (const { p, out } of walls.flat()) assert.ok(stop(p.x + out.x * 0.3, p.z + out.z * 0.3));
  let open = 0, steep = 0;
  for (let d = 100; d < CLIMB_LENGTH; d += 20) for (const offset of [-40, -25, 25, 40]) {
    const { point, right } = climbFrame(d), x = point.x + right.x * offset, z = point.z + right.z * offset;
    if (steepness(x, z) > 55) { steep++; assert.ok(stop(x, z)); } else if (!stop(x, z)) open++;
  }
  assert.ok(open > 1500 && steep > 0, `${open} open, ${steep} steep`);
});

test('what plants keep clear of includes every sign, lamp, chevron and post', async () => {
  const site = await readSite();
  for (const { p } of [...signs, ...lamps, ...chevrons, ...kilometrePosts]) assert.ok(site.furniture(p.x, p.z, 0.1));
  const { point, right } = climbFrame(3000);
  assert.ok(!site.furniture(point.x + right.x * 200, point.z + right.z * 200, 0.1));
});

test('distance to an outline is 0 inside and metres outside', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.deepEqual([[5, 5], [13, 5], [13, 14], [-2, 3]].map(([x, z]) => outlineDistance(square, x, z)), [0, 3, 5, 2]);
});

test('every line of a guide sign keeps its name, number and border apart', async () => {
  for (const [name, rows] of Object.entries({ ...loop.guides, ...climb.guides })) {
    const { data, info } = await sharp(drawGuide(rows)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    rows.forEach((row, i) => {
      const inked = [];
      for (let x = 24; x < info.width - 13; x++) for (let y = 30 + i * 66; y < 84 + i * 66; y++) if (data[(y * info.width + x) * 3] > 120) { inked.push(x); break; }
      assert.ok(inked[0] >= 28 && inked.at(-1) <= info.width - 28, `${name}: ${row.place} touches the border`);
      const widest = Math.max(...inked.slice(1).map((x, k) => x - inked[k] - 1));
      if (row.distance) assert.ok(widest >= 30, `${name}: ${row.place} ${row.distance}, ${widest} apart`);
    });
    const [, width, height] = [...loop.signs, ...signs].find(s => s.name === name).panels[0];
    assert.ok(Math.abs(width / height - info.width / info.height) < 0.03, `${name} is stretched`);
  }
});

test('a sign before the fork shows each approach where the roads go', () => {
  const heading = tangent => Math.atan2(tangent.x, tangent.z) * 180 / Math.PI, wrap = a => ((a % 360) + 540) % 360 - 180;
  const start = heading(roadFrame(0).tangent), climbs = heading(climbFrame(CLIMB_LENGTH).tangent);
  // Positive turns go to the right. Away from the fork the climb runs backwards.
  const out = { start, climb: climbs + 180 }, turn = (from, to) => wrap(from - out[to]);
  const wanted = {
    forkLap: [loop, start, { 'Gohtong Jaya': 'climb', 'Kuala Lumpur': 'climb', 'Chin Swee': 'start' }],
    forkUp: [climb, climbs, { 'Chin Swee': 'start', 'Genting Highlands': 'start' }],
  };
  for (const [name, [road, from, places]] of Object.entries(wanted)) {
    const sign = road.signs.find(s => s.name === name);
    assert.ok(sign, name);
    const away = (road === loop ? ROAD_LENGTH : CLIMB_LENGTH) - sign.d;
    assert.ok(away > 45 && away < 200, `${name} stands ${away} m before the fork`);
    assert.equal(sign.heading, 1);
    assert.deepEqual(road.guides[name].map(r => r.place).sort(), Object.keys(places).sort());
    for (const { place, direction } of road.guides[name]) {
      const angle = direction === 'ahead' ? 0 : direction, real = turn(from, places[place]);
      assert.ok(Math.abs(wrap(angle - real)) < 25, `${name}: ${place} points ${angle}, the road goes ${real}`);
    }
  }
  assert.ok(turn(start, 'climb') < -150, 'a sharp turn to the left');
  for (const { place, direction } of loop.guides.guideExit) assert.ok(!direction, `${place} is not ahead at the fork`);
});

test('at most 120,000 triangles within 350 m of any point of the climb', () => {
  const centres = everything.flatMap(mesh => [...triangles(mesh)].map(([a]) => [mesh.positions[a * 3], mesh.positions[a * 3 + 2]]));
  let most = 0, at;
  for (let d = 0; d < CLIMB_LENGTH; d += 100) {
    const { x, z } = climbFrame(d).point, count = centres.filter(c => Math.hypot(c[0] - x, c[1] - z) < 350).length;
    if (count > most) { most = count; at = d; }
  }
  console.log(`${own.reduce((sum, m) => sum + m.indices.length / 3, 0)} triangles beside the climb, at most ${most} within 350 m, at ${at} m`);
  assert.ok(most <= 120000);
});
