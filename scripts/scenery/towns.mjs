// Genting Sempah and Gohtong Jaya: mapped footprints along the climb with interpreted heights and fronts, then invented shophouse rows.
// public/models/CREDITS.md says which is which.
import { climbFrame, climbLegs, nearestClimb, outsideClimb } from '../../components/game/environment/climb.ts';
import { dropAt, plazaExtra } from '../../components/game/environment/toll.ts';
import { nearestLoopPoint, ROAD_WIDTH } from '../../components/game/environment/track.ts';
import { cellKey } from '../../components/game/world/cells.ts';
import { lawnOutline } from '../climb/entrance.mjs';
import { readGround } from '../climb/ground.mjs';
import { LOOP_AREA } from '../climb/land.mjs';
import { readMap } from '../climb/sources.mjs';
import { UNDERPASS, underpassAt } from '../climb/underpass.mjs';
import {
  along, at, box, building, edgesOf, Geometry, hippedRoof, inside, linear, makePrism, mappedRoof, parapet, push, raise, randomFrom, ring, walls, weather, whole,
} from './resort.mjs';

/** Metres kept free outside the pavement: rails, drains and signs stand there. */
export const CLEAR = { mapped: 5, row: 10, forecourt: 6 };
// Farther than this from the road, a building keeps its shape and windows but no balconies, awnings or roof plant.
const NEAR = 150;
// Measured: the hill hides these from every point of the climb within 1,800 m.
const HIDDEN = new Set([386815912, 538861119, 737865786, 737865787, 737865788, 1030871159, 1030871160, 1030871210, 1030871211, 1030872458, 1030872459, 1030872461]);
// On the map, but bare ground in pictures of May 2024: the old police building at Genting Sempah.
const GONE = new Set([1030872463]);
const TEMPLE = 694055760, HALL = 1213406844, POLICE = 175769626, HOTEL = 483576460, MOSQUE = 1213493510;
const MAX_SHIFT = { [POLICE]: 32 };
const STOREY = { shop: 3.4, staff: 3.1, balcony: 3.2, punched: 3.2, mall: 4, carpark: 3.2 };

const middleOf = loop => [0, 1].map(axis => loop.reduce((sum, p) => sum + p[axis], 0) / loop.length);
const signedArea = loop => loop.reduce((sum, a, i) => { const b = loop[(i + 1) % loop.length]; return sum + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0);
const areaOf = loop => Math.abs(signedArea(loop));
/** Points along an outline, no more than `step` metres apart. */
export const outlinePoints = (loop, step = 3) => loop.flatMap((a, i) => {
  const b = loop[(i + 1) % loop.length], count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  return Array.from({ length: count }, (_, k) => along(a, b, k / count));
});
/** Metres between a position and the nearest pavement of climb or loop. */
export function outsideRoads([x, z]) {
  const loop = x > -200 && z < 200 ? nearestLoopPoint(x, z).away - ROAD_WIDTH / 2 : Infinity;
  return Math.min(outsideClimb(x, z), loop, underpassAt(x, z).away - UNDERPASS.wall);
}
export const overlap = (one, other) => outlinePoints(one).some(p => inside(p, other)) || outlinePoints(other).some(p => inside(p, one)) || inside(middleOf(one), other);

/** Drops corners that bend the outline by less than `tolerance` metres. */
function simplify(outline, tolerance) {
  let loop = outline.filter((p, i) => Math.hypot(p[0] - outline.at(i - 1)[0], p[1] - outline.at(i - 1)[1]) > 0.05);
  for (;;) {
    if (loop.length <= 4) return loop;
    const bends = loop.map((b, i) => {
      const a = loop.at(i - 1), c = loop[(i + 1) % loop.length], long = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / long;
    });
    const least = bends.indexOf(Math.min(...bends));
    if (bends[least] > tolerance) return loop;
    loop = loop.filter((_, i) => i !== least);
  }
}

function nearestRoad(center, height) {
  const [leg] = climbLegs(...center, 64), distance = leg?.distance ?? nearestClimb(center[0], height, center[1]).distance, { point } = climbFrame(distance);
  return { distance, away: Math.hypot(center[0] - point.x, center[1] - point.z), point: [point.x, point.z], y: point.y };
}

/** Moves an outline straight away from the road until it is clear, or returns null when that takes too far. */
function clearOf(outline, road, limit) {
  const center = middleOf(outline), length = Math.hypot(center[0] - road[0], center[1] - road[1]) || 1, out = [(center[0] - road[0]) / length, (center[1] - road[1]) / length];
  for (let shift = 0; shift <= limit; shift += 1) {
    const moved = outline.map(p => push(p, out, shift));
    if (outlinePoints(moved).every(p => outsideRoads(p) >= CLEAR.mapped)) return { outline: moved, shift };
  }
  return null;
}

/** Style and height of a mapped building. Only `building:levels` is surveyed; the rest is judged from use, size and place. */
function designOf({ id, tags }, area, road, center) {
  const levels = +tags['building:levels'] || 0, sempah = center[1] > 5700;
  const tall = (kind, count, extra = 0) => ({ kind, height: extra + count * STOREY[kind] });
  if (id === TEMPLE) return { special: 'temple', height: 4.4 };
  if (id === HALL) return { special: 'hall', height: 5.4 };
  if (id === MOSQUE) return { special: 'mosque', kind: 'mall', height: 8 };
  if (id === POLICE) return { ...tall('punched', 2), sign: 'polis' };
  if (id === HOTEL) return { ...tall('punched', 4, 5), sign: 'hotel' };
  if (tags.amenity === 'fuel') return { special: 'canopy', height: 5.6, pumps: true, sign: 'minyak' };
  if (tags.building === 'roof') return { special: 'canopy', height: 5 };
  if (tags.building === 'garage') return tall('carpark', levels || 3);
  if (tags.building === 'hotel') return tall('punched', levels || 9, 5);
  if (tags.building === 'apartments') return tall('balcony', levels ? levels - 1 : 12, 5);
  if (tags.religion) return tall('staff', 2);
  if (tags.building === 'retail' && area > 2500 || area > 2500) return tall('mall', Math.min(5, levels || 3), 5.5);
  if (tags.building === 'commercial' || tags.building === 'retail') return tall('shop', (levels || 3) - 1, 3.8);
  if (area < 170) return { kind: 'house', height: 4.6 };
  if (sempah) return area < 330 ? { kind: 'house', height: 5.2 } : tall('shop', 1, 3.8);
  // The star-shaped towers above Gohtong Jaya.
  if (area > 700 && area < 780 && tags.corners > 30) return tall('balcony', 11, 5);
  if (area < 330) return tall('staff', 2);
  return road.away < 110 ? tall('shop', 2, 3.8) : tall('staff', 5);
}

const readerOf = ground => ([x, z]) => ground.heightAt(x, z);
/** Whether the outline, with its eaves, stays over built ground. */
function onBuiltGround(ground) {
  const cells = new Set(ground.cells.map(cell => cell.key)), { minX, minZ, maxX, maxZ } = LOOP_AREA;
  return outline => outline.every(([x, z]) => [-6, 6].every(dx => [-6, 6].every(dz => cells.has(cellKey(x + dx, z + dz)) || (x + dx > minX && x + dx < maxX && z + dz > minZ && z + dz < maxZ))));
}

/** The edge that faces a road point. */
export function frontOf(loop, road) {
  const score = ({ a, b, n, length }) => { const m = along(a, b, 0.5), away = Math.hypot(road[0] - m[0], road[1] - m[1]); return ((road[0] - m[0]) * n[0] + (road[1] - m[1]) * n[1]) / away * Math.min(length, 14); };
  return edgesOf(loop).reduce((best, edge) => score(edge) > score(best) ? edge : best);
}

/** Heights 1 m outside a front. */
const alongFront = (height, { a, b, n }) => Array.from({ length: 21 }, (_, i) => height(push(along(a, b, i / 20), n, 1)));

/** The part of an outline whose distance `at(p)` is at least 0. */
const cut = (loop, at) => loop.flatMap((p, i) => {
  const q = loop[(i + 1) % loop.length], s = at(p), t = at(q);
  return [...(s >= 0 ? [p] : []), ...(s >= 0 !== t >= 0 ? [along(p, q, s / (s - t))] : [])];
});

/** One or two shops wide, so that no floor stands far above the pavement. */
const SHOP = 4.8, STEP = 1.5;
/** A shop row on sloping ground as bays, each with its own floor, or null where it needs none or its outline does not divide. */
function baysOf(outline, front, height) {
  const ground = alongFront(height, front), rise = list => Math.max(...list) - Math.min(...list), shops = Math.round(front.length / SHOP);
  if (rise(ground) < STEP) return null;
  const riseOver = metres => { const span = Math.ceil(metres / front.length * 20); return Math.max(...ground.map((_, i) => rise(ground.slice(i, i + span + 1)))); };
  const wide = riseOver(SHOP * 2) > STEP ? 1 : 2, count = Math.ceil(shops / wide);
  const across = ([x, z]) => ((x - front.a[0]) * front.d[0] + (z - front.a[1]) * front.d[1]) / front.length * shops;
  const cuts = Array.from({ length: count - 1 }, (_, i) => (i + 1) * wide);
  if (cuts.some(line => outline.filter((p, i) => across(p) >= line !== across(outline[(i + 1) % outline.length]) >= line).length !== 2)) return null;
  return Array.from({ length: count }, (_, i) => {
    const bay = cut(cut(outline, p => i ? across(p) - cuts[i - 1] : 1), p => i < count - 1 ? cuts[i] - across(p) : 1);
    if (bay.length > 4) return bay;
    // Four corners would get a pitched roof of their own: a fifth in the back wall keeps the row's flat one.
    const back = edgesOf(bay).findIndex(({ n }) => n[0] * front.n[0] + n[1] * front.n[1] < -0.7);
    return bay.flatMap((p, k) => k === back ? [p, along(p, bay[(k + 1) % bay.length], 0.5)] : [p]);
  });
}

/** Deepest and shallowest forecourt, the level walk along the shops with its kerb, and the steepest way from there to the outer edge. */
const COURT = { most: 10, least: 2, walk: 2, kerb: 0.14, slant: 0.16 };
/** Pavement and parking from a building's front towards the road, or null when the hill or the road leaves no room. Its outer edge meets the ground where the slant allows. */
function forecourtOf({ prism, road, id, bay }, ground, taken, { fill = 2.5, least = COURT.least } = {}) {
  const { a, b, n, length } = frontOf(prism.loop, road), walk = prism.base + 0.12, foot = walk - COURT.kerb, columns = Math.max(1, Math.round(length / 4));
  const own = ({ loop, row }) => loop === prism.loop || bay && row === id;
  for (let depth = COURT.most; depth >= least; depth--) {
    const outline = [a, b, push(b, n, depth), push(a, n, depth)], slope = depth - COURT.walk, place = (s, out) => push(along(a, b, s), n, out);
    if (outlinePoints(outline, 2).some(p => p !== a && p !== b && outsideRoads(p) < CLEAR.forecourt) || taken.some(other => !own(other) && overlap(outline, other.loop))) continue;
    // One straight outer edge, so that the parking bays lie in a plane.
    const edge = [0, 1].map(s => Math.max(foot - slope * COURT.slant, Math.min(foot + slope * COURT.slant, ground(place(s, depth)) + 0.1)));
    const topAt = (s, out) => out <= COURT.walk ? walk : foot + (edge[0] + (edge[1] - edge[0]) * s - foot) * (out - COURT.walk) / slope;
    const spots = Array.from({ length: columns * 2 + 1 }, (_, i) => i / columns / 2).flatMap(s => Array.from({ length: depth }, (_, i) => [s, i + 1]));
    if (spots.some(([s, out]) => { const above = topAt(s, out) - ground(place(s, out)); return above < 0.02 || above > (out === depth ? 1.2 : fill); })) continue;
    return { outline, depth, columns, topAt, owner: prism.name, row: id };
  }
  return null;
}

/** Stretches lined with invented rows, in metres from Sempah: where they may stand, how many, and how far the ground may fall behind the shop floor. */
const ROWS = [
  { from: 500, to: 760, most: 6, drop: 9 }, { from: 920, to: 1060, most: 2 }, { from: 1395, to: 1460, most: 1 }, { from: 7060, to: 7760, most: 9 }, { from: 7780, to: 8690, most: 11 },
];

/** Inside of the long curve where the climb passes Gohtong Jaya's roundabout. No rows stand here. */
export const ROUNDABOUT = { center: [-1580, 1302], radius: 95 };

async function plan(ground) {
  const { places } = await readMap(), height = readerOf(ground), built = onBuiltGround(ground), buildings = [], taken = [];
  const add = (shape, details, road) => {
    const outline = signedArea(shape) > 0 ? [...shape].reverse() : shape;
    const heights = outlinePoints(outline, 4).map(height).sort((a, b) => a - b), middle = heights[Math.floor(heights.length / 2)], front = frontOf(outline, road.point);
    // The door is level with the ground outside it, unless that would lift the building off a steep plot. No part of the front is buried.
    const outside = alongFront(height, front), highest = Math.max(...outside), door = Math.max(outside[6], outside[10], outside[14]);
    const base = details.base ?? (details.bay ? highest + 0.15 : Math.max((road.away < NEAR ? Math.min(Math.max(door, middle), middle + 2) : middle) + 0.15, highest - 0.3));
    const top = Math.max(base + details.height, heights.at(-1) + 3), near = Math.min(...outline.map(p => outsideRoads(p)));
    const prism = makePrism({ name: details.name, outline, base, top, kind: details.kind, plain: Math.min(near, road.away) > NEAR });
    buildings.push({ ...details, prism, road: road.point, distance: road.distance, away: road.away });
    taken.push(prism.loop);
  };

  const candidates = places.map(place => {
    const corners = place.outline.length, loop = simplify(place.outline, 0.35), center = middleOf(loop);
    return { ...place, loop, center, area: areaOf(loop), tags: { ...place.tags, corners } };
  }).filter(place => !HIDDEN.has(place.id) && !GONE.has(place.id) && place.tags.building !== 'construction' && place.area > 12 && place.center[1] > 300 && built(place.loop)).sort((a, b) => b.area - a.area);
  for (const place of candidates) {
    const road = nearestRoad(place.center, height(place.center));
    if (road.away > 900 || road.away > 400 && place.area < 130) continue;
    const clear = clearOf(simplify(place.loop, road.away > NEAR + 60 ? 1.6 : 0.8), road.point, MAX_SHIFT[place.id] ?? 14);
    // Small outlines inside larger ones are stairs and annexes of the same building.
    if (!clear || taken.some(other => overlap(clear.outline, other))) continue;
    const details = { name: `town_${place.id}`, id: place.id, mapped: true, shift: clear.shift, ...designOf(place, place.area, road, place.center) };
    const outline = signedArea(clear.outline) > 0 ? clear.outline.toReversed() : clear.outline, front = frontOf(outline, road.point), bays = details.kind === 'shop' && road.away < NEAR && baysOf(outline, front, height);
    if (!bays) { add(outline, details, road); continue; }
    bays.forEach((bay, i) => {
      const center = middleOf(bay), { distance, away } = nearestRoad(center, height(center));
      // Every bay faces the way the row does.
      add(bay, { ...details, bay: true, name: i ? `${details.name}_${i}` : details.name }, { distance, away, point: push(center, front.n, 60) });
    });
  }

  const forecourts = [], used = buildings.map(({ prism, id, bay }) => ({ loop: prism.loop, row: bay && id }));
  for (const { from, to, most, drop = 6 } of ROWS) {
    let count = 0;
    for (const side of [1, -1]) for (let d = from; d < to && count < most; d += 6) {
      const random = randomFrom(`row ${side} ${d}`), units = 4 + Math.floor(random() * 4), length = units * 4.8, depth = 12 + Math.floor(random() * 3), { point, right, tangent } = climbFrame(d);
      if (side < 0) point.y -= dropAt(d);
      const setback = ROAD_WIDTH / 2 + plazaExtra(d, side) + CLEAR.row + 1 + random() * 3, corner = (s, t) => [point.x + tangent.x * s * length / 2 + right.x * side * (setback + t), point.z + tangent.z * s * length / 2 + right.z * side * (setback + t)];
      const outline = [corner(-1, 0), corner(1, 0), corner(1, depth), corner(-1, depth)], wide = [corner(-1.35, -3), corner(1.35, -3), corner(1.35, depth + 3), corner(-1.35, depth + 3)];
      const front = [-1, -0.5, 0, 0.5, 1].map(s => height(corner(s, -1))), all = outlinePoints(outline).map(height), land = Math.max(...front) + 0.15;
      if (land < point.y - 4.5 || land > point.y + 2 || Math.max(...all) > land + 4) continue;
      if (Math.hypot(corner(0, 0)[0] - ROUNDABOUT.center[0], corner(0, 0)[1] - ROUNDABOUT.center[1]) < ROUNDABOUT.radius) continue;
      if (outlinePoints(outline).some(p => outsideRoads(p) < CLEAR.row) || used.some(other => overlap(wide, other.loop)) || !built(outline)) continue;
      // Below the road a row stands on a filled platform, so that its forecourt meets the verge. Without a forecourt it stands elsewhere.
      const loop = signedArea(outline) > 0 ? outline.toReversed() : outline, name = `town_row_${count}_${from}`, spot = { point: [point.x, point.z], distance: d, away: setback };
      let base, court;
      for (const up of [-0.4, 0, 0.5, 1]) {
        base = Math.max(land, point.y + up);
        court = base - Math.min(...all) <= drop + 1.5 && forecourtOf({ prism: { name, loop, base }, road: spot.point }, height, used, { fill: 6, least: 4 });
        if (court) break;
      }
      if (!court) continue;
      const storeys = random() < 0.6 ? 3 : 2;
      add(outline, { name, mapped: false, kind: 'shop', height: 3.8 + (storeys - 1) * STOREY.shop, base, sign: ['restoran', 'kedai', null][count % 3] }, spot);
      forecourts.push(court);
      used.push({ loop: buildings.at(-1).prism.loop }, { loop: court.outline });
      count++;
      d += length / 2 + 6;
    }
  }
  for (const item of buildings) {
    const { away, special, kind, mapped } = item;
    if (!mapped || away > 110 || !(special === 'temple' || special === 'hall' || ['shop', 'punched', 'mall'].includes(kind))) continue;
    const court = forecourtOf(item, height, used);
    if (court) { forecourts.push(court); used.push({ loop: court.outline, row: item.bay && item.id }); }
  }
  return { buildings, forecourts, island: islandAt(height, used.map(({ loop }) => loop)), height };
}

const discAt = ([x, z], radius, sides = 20) => Array.from({ length: sides }, (_, i) => [x + Math.cos(i / sides * Math.PI * 2) * radius, z + Math.sin(i / sides * Math.PI * 2) * radius]);
/** The planted bed in the roundabout: as near its middle as the mapped roof there allows. */
function islandAt(height, taken) {
  for (let r = 0; r < 40; r += 4) for (let i = 0; i < 12; i++) {
    const center = [ROUNDABOUT.center[0] + Math.cos(i * Math.PI / 6) * r, ROUNDABOUT.center[1] + Math.sin(i * Math.PI / 6) * r], outline = discAt(center, 13);
    if (outline.some(p => outsideRoads(p) < CLEAR.row) || taken.some(other => overlap(outline, other))) continue;
    const heights = [center, ...outline, ...discAt(center, 7)].map(height);
    return { center, outline, low: Math.min(...heights), high: Math.max(...heights) };
  }
  return null;
}

const plans = new WeakMap();
/** The plan of both towns over a ground from readGround(). */
export async function planTowns(ground) {
  ground ??= await readGround();
  if (!plans.has(ground)) plans.set(ground, plan(ground));
  return plans.get(ground);
}

/** Everything the towns stand on, for keeping trees and signs away: buildings, forecourts, the roundabout bed and the lawn at Genting Sempah, in metres. */
export async function townFootprints(ground) {
  const { buildings, forecourts, island } = await planTowns(ground);
  return [...buildings.map(({ prism }) => ({ outline: prism.loop })), ...forecourts.map(({ outline }) => ({ outline })), ...(island ? [{ outline: island.outline }] : []), { outline: lawnOutline() }];
}

// ---------------------------------------------------------------- shapes

const CREAM = linear('#fdf0d2'), RED = linear('#b8352a'), GOLD = linear('#f0b63a'), CONCRETE = linear('#c6c5bb');
const shade = (color, k) => color.map(v => v * k);

/** Walls from an outline down into the ground. */
function foundation(out, loop, ground, top, color = CONCRETE) {
  for (const { a, b, n, length } of edgesOf(loop)) {
    const pieces = Math.max(1, Math.round(length / 6));
    for (let i = 0; i < pieces; i++) {
      const p = along(a, b, i / pieces), q = along(a, b, (i + 1) / pieces), low = Math.min(...[p, q, along(p, q, 0.5)].map(s => ground(push(s, n, 0.3)))) - 1.2;
      if (low < top) out.quad([at(p, low), at(q, low), at(q, top), at(p, top)], whole('blank'), weather(color, low, top + 20, 1));
    }
  }
}

function signBoard(out, edge, tile, width, y, depth = 0.2) {
  const wide = Math.min(width, edge.length * 0.9), tall = wide / 7, center = along(edge.a, edge.b, 0.5), face = push(center, edge.n, depth + 0.16);
  box(out, push(center, edge.n, depth), edge.d, [wide + 0.3, 0.24, tall + 0.3], y - 0.15, 'white', shade(CREAM, 0.6));
  const l = push(face, edge.d, -wide / 2), r = push(face, edge.d, wide / 2);
  out.quad([at(l, y), at(r, y), at(r, y + tall), at(l, y + tall)], whole(tile), [1, 1, 1]);
}

function canopy({ prism, pumps }, out, ground, random) {
  const { loop, base, top } = prism, color = linear(pumps ? '#e9ece6' : '#c9cfcb'), edges = edgesOf(loop), long = edges.reduce((a, b) => b.length > a.length ? b : a), deep = 0.9;
  for (const { a, b } of edges) out.quad([at(a, top - deep), at(b, top - deep), at(b, top), at(a, top)], whole('band'), pumps ? linear('#6fa08d') : color);
  mappedRoof(out, prism, top, color);
  const first = out.positions.length / 3;
  mappedRoof(out, prism, top - deep, shade(color, 0.5));
  for (let i = first * 3 + 1; i < out.normals.length; i += 3) out.normals[i] = -1;
  for (let i = out.indices.length - 3; i >= 0 && out.indices[i] >= first; i -= 3) [out.indices[i + 1], out.indices[i + 2]] = [out.indices[i + 2], out.indices[i + 1]];
  if (pumps) {
    mappedRoof(out, prism, base + 0.1, linear('#d2d1c6'));
    foundation(out, loop, ground, base + 0.1);
  }
  const center = middleOf(loop), posts = Math.max(2, Math.round(long.length / 9)), depth = areaOf(loop) / long.length;
  for (let i = 0; i < posts; i++) for (const side of depth > 9 ? [-1, 1] : [0]) {
    const p = push(push(center, long.d, ((i + 0.5) / posts - 0.5) * long.length * 0.86), long.n, side * depth * 0.28);
    if (!inside(p, loop)) continue;
    const low = ground(p) - 0.8;
    box(out, p, long.d, [0.5, 0.5, top - deep - low], low, 'white', shade(color, 0.8));
    if (!pumps) continue;
    box(out, p, long.d, [5, 1.3, base + 0.2 - low], low, 'blank', CONCRETE);
    for (const s of [-1.5, 1.5]) box(out, push(p, long.d, s), long.d, [0.9, 0.6, 1.7], base + 0.2, 'white', random() < 0.5 ? linear('#d9d4c4') : linear('#4e7c6b'));
  }
}

/** A Hindu hill temple: a low hall, a stepped gate tower over the door and a small dome over the shrine. */
function temple({ prism, road }, out, context) {
  const { loop, base, top } = prism, front = frontOf(loop, road), stripes = linear('#c8553d');
  foundation(out, loop, context.ground, base);
  for (const { a, b, n, length } of edgesOf(loop)) {
    out.quad([at(a, base), at(b, base), at(b, top), at(a, top)], whole('white'), CREAM);
    for (let i = 0, count = Math.max(1, Math.round(length / 1.6)); i < count; i += 2) {
      const p = push(along(a, b, i / count), n, 0.04), q = push(along(a, b, Math.min(1, (i + 1) / count)), n, 0.04);
      out.quad([at(p, base), at(q, base), at(q, base + 1.3), at(p, base + 1.3)], whole('white'), stripes);
    }
  }
  mappedRoof(out, prism, top, linear('#d8d0bd'));
  parapet(out, loop, top, 0.9, 0.5, () => linear('#e6b75a'), () => linear('#4f9a94'));
  const wide = Math.min(6.4, front.length * 0.7), deep = 4.2, gate = push(along(front.a, front.b, 0.5), front.n, 0.4 - deep / 2);
  const low = Math.min(...[-1, 1].map(s => context.ground(push(push(gate, front.d, s * wide / 2), front.n, deep / 2)))) - 1;
  box(out, gate, front.d, [wide, deep, base + 4.6 - low], low, 'white', linear('#f3dfb0'));
  const door = push(gate, front.n, deep / 2 + 0.05), l = push(door, front.d, -1.1), r = push(door, front.d, 1.1);
  out.quad([at(l, base), at(r, base), at(r, base + 3), at(l, base + 3)], whole('white'), linear('#3a2119'));
  let y = base + 4.6;
  for (let level = 0; level < 5; level++) {
    const k = 1 - level * 0.13, tall = 1.45 - level * 0.12, size = [wide * k, deep * k];
    box(out, gate, front.d, [...size, tall], y, 'gopuram', [1, 1, 1]);
    box(out, gate, front.d, [size[0] + 0.35, size[1] + 0.35, 0.16], y + tall, 'white', level % 2 ? linear('#4f9a94') : linear('#d98a3d'));
    y += tall + 0.16;
  }
  // The barrel-shaped crown with its row of finials.
  const long = wide * 0.44, arc = 5, half = deep * 0.24, edge = (s, i) => push(push(gate, front.d, s * long / 2), front.n, Math.cos(i / arc * Math.PI) * half), rise = i => y + Math.sin(i / arc * Math.PI) * 1.1;
  for (let i = 0; i < arc; i++) out.quad([at(edge(-1, i), rise(i)), at(edge(1, i), rise(i)), at(edge(1, i + 1), rise(i + 1)), at(edge(-1, i + 1), rise(i + 1))], whole('white'), linear('#c8553d'));
  for (const s of [1, -1]) for (let i = 1; i < arc - 1; i++) {
    const tip = at(edge(s, 0), y), p = at(edge(s, i), rise(i)), q = at(edge(s, i + 1), rise(i + 1));
    out.quad(s > 0 ? [tip, q, p, p] : [tip, p, q, q], whole('white'), linear('#e6b75a'));
  }
  for (const s of [-0.7, 0, 0.7]) ring(out, push(gate, front.d, s * long / 2), 5, 0, [[0.16, y + 1], [0.24, y + 1.35], [0.02, y + 1.9]], 'white', GOLD);
  const shrine = push(middleOf(loop), front.n, -3);
  box(out, shrine, front.d, [3.4, 3.4, 1.5], top, 'gopuram', [1, 1, 1]);
  ring(out, shrine, 8, 0, [[1.8, top + 1.5], [1.9, top + 2.1], [1.4, top + 2.9], [0.4, top + 3.4], [0.25, top + 3.8], [0.02, top + 4.4]], 'white', linear('#4f9a94'));
}

/** A memorial hall: arched windows between red posts under two sweeping roofs. */
function hall({ prism, road }, out, context) {
  const { loop, base, top } = prism, tile = linear('#4d7a66');
  foundation(out, loop, context.ground, base);
  for (const { a, b, n, length } of edgesOf(loop)) for (let i = 0, count = Math.max(1, Math.round(length / 5)); i < count; i++) {
    const p = along(a, b, i / count), q = along(a, b, (i + 1) / count);
    out.quad([at(p, base), at(q, base), at(q, top), at(p, top)], whole('pagoda'), CREAM);
    ring(out, push(p, n, 0.5), 6, 0, [[0.2, context.ground(push(p, n, 0.5)) - 0.6], [0.2, top - 0.1]], 'white', RED);
  }
  const four = loop.length === 4 ? loop : boxAround(loop), [a, b, c, d] = four, inner = four.map(p => along(p, middleOf(four), 0.36));
  hippedRoof(out, [a, b, c, d], top, top + 3.4, 1.4, 'glaze', tile);
  foundation(out, inner, () => top + 1.4, top + 4, RED);
  hippedRoof(out, inner, top + 4, top + 6.4, 1.2, 'glaze', tile);
  signBoard(out, frontOf(loop, road), 'dewan', 5, top - 1.1, 0.75);
}
function boxAround(loop) {
  const long = edgesOf(loop).reduce((a, b) => b.length > a.length ? b : a), center = middleOf(loop), spans = [long.d, long.n].map(axis => loop.map(p => (p[0] - center[0]) * axis[0] + (p[1] - center[1]) * axis[1]));
  const corner = (s, t) => push(push(center, long.d, s), long.n, t), [[s0, s1], [t0, t1]] = spans.map(v => [Math.min(...v), Math.max(...v)]);
  return [corner(s0, t1), corner(s1, t1), corner(s1, t0), corner(s0, t0)];
}

/** The mapped mosque near Awana: a prayer hall, a ribbed dome and one minaret. */
function mosque({ prism }, out, context, random) {
  const { loop, top } = prism, white = linear('#f4f1e6'), blue = linear('#4f8f9c'), center = middleOf(loop);
  walls(out, prism, 'mall', { ...context, random, tint: white });
  mappedRoof(out, prism, top, linear('#cfd2c8'));
  parapet(out, loop, top, 1, 0, () => white, () => blue);
  const r = Math.min(9, Math.sqrt(prism.area) * 0.2);
  ring(out, center, 12, 0, [[r, top], [r, top + 2.6], [r + 0.4, top + 2.6], [r + 0.4, top + 3.1], [r * 1.02, top + 3.1]], 'white', white);
  ring(out, center, 12, 0, [[r * 1.02, top + 3.1], [r * 1.06, top + 3.1 + r * 0.3], [r * 0.86, top + 3.1 + r * 0.7], [r * 0.45, top + 3.1 + r], [0.1, top + 3.1 + r * 1.15]], 'white', blue);
  ring(out, center, 5, 0, [[0.2, top + 3 + r * 1.15], [0.05, top + 6 + r * 1.15]], 'white', GOLD);
  const spot = loop.map(p => along(p, center, 0.18)).find(p => inside(p, loop)) ?? center, tall = top + 17;
  ring(out, spot, 8, 0, [[1.7, top - 0.5], [1.6, tall], [2.4, tall + 0.5], [2.4, tall + 1.4], [1.2, tall + 1.4], [1.2, tall + 4.2], [1.5, tall + 4.2], [1.1, tall + 5.4], [0.05, tall + 7.4]], 'white', corner => corner[1] > tall + 4.1 ? blue : white);
}

function islandBed({ center, low, high }) {
  const out = new Geometry(), rim = high + 0.55, green = linear('#5f8a3c'), stone = linear('#a9a79c');
  ring(out, center, 20, 0, [[13, low - 1], [13, rim]], 'blank', CONCRETE);
  ring(out, center, 20, 0, [[13, rim], [12.5, rim]], 'white', CREAM);
  ring(out, center, 20, 0, [[12.5, rim - 0.1], [9.2, rim + 0.5]], 'white', corner => green.map((v, i) => v * (0.85 + 0.15 * Math.sin(corner[0] * 1.7 + corner[2] + i))));
  ring(out, center, 20, 0, [[9.2, rim + 0.5], [8.9, rim + 0.95], [7.8, rim + 0.95], [7.5, rim + 0.5]], 'white', corner => Math.sin(corner[0] * 2.3 + corner[2] * 1.9) > 0 ? linear('#c8455a') : linear('#e6b23c'));
  ring(out, center, 20, 0, [[7.5, rim + 0.5], [3.4, rim + 0.9]], 'white', green);
  ring(out, center, 8, 0, [[3.4, rim + 0.3], [3.4, rim + 1.6], [0.1, rim + 1.6]], 'blank', stone);
  // Three leaning slabs, like ridges behind each other.
  for (const [shift, wide, tall, tone] of [[-1.1, 3.6, 4.6, 0.75], [0, 4.6, 6.6, 0.95], [1.1, 2.8, 3.4, 0.85]]) {
    const d = [0.8, 0.6], n = [-d[1], d[0]], c = push(center, n, shift), foot = s => push(c, d, s * wide / 2), y = rim + 1.6, paint = shade(CREAM, tone);
    for (const side of [1, -1]) {
      const face = s => push(foot(s * side), n, side * 0.3), peak = s => push(foot(0.1 + s * side * 0.02), n, side * 0.3);
      out.quad([at(face(-1), y), at(face(1), y), at(peak(1), y + tall), at(peak(-1), y + tall)], whole('white'), paint);
    }
    for (const s of [-1, 1]) {
      const p = push(foot(s), n, s * 0.3), q = push(foot(s), n, -s * 0.3), tip = foot(0.1);
      out.quad([at(p, y), at(q, y), at(push(tip, n, -s * 0.3), y + tall), at(push(tip, n, s * 0.3), y + tall)], whole('white'), shade(paint, 0.8));
    }
  }
  return out.data('town_island');
}

const WALK = linear('#d2d1c6'), TARMAC = linear('#8d8e8c'), LINE = [0.85, 0.85, 0.82], PAINT = 0.1;
/** Bays side by side where the forecourt is deep enough, otherwise one row of bays along it: metres along the shops and out from them. */
const PARKING = [{ wide: 2.6, long: 4.8 }, { wide: 5.6, long: 2 }];
/** A walk along the shop fronts, tarmac with marked parking bays beyond its kerb, and sides down into the ground. */
function pave({ outline: [a, b, , d], depth, columns, topAt }, ground, index) {
  const out = new Geometry(), length = Math.hypot(b[0] - a[0], b[1] - a[1]), across = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], ahead = [(d[0] - a[0]) / depth, (d[1] - a[1]) / depth];
  const spot = (s, far, y = topAt(s, far)) => at(push(along(a, b, s), ahead, far), y);
  /** A quad that shows its face to the direction [x, y, z]. */
  const face = (corners, [x, y, z], tile, color) => {
    const [p, q, r] = corners, u = q.map((v, i) => v - p[i]), v = r.map((w, i) => w - p[i]);
    const facing = (u[1] * v[2] - u[2] * v[1]) * x + (u[2] * v[0] - u[0] * v[2]) * y + (u[0] * v[1] - u[1] * v[0]) * z;
    out.quad(facing > 0 ? corners : [corners[1], corners[0], corners[3], corners[2]], whole(tile), color);
  };
  const flat = (s0, s1, near, far, tile, color, lift = 0) => face([[s0, near], [s1, near], [s1, far], [s0, far]].map(([s, f]) => { const p = spot(s, f, topAt(s, Math.max(f, near + 1e-3))); p[1] += lift; return p; }), [0, 1, 0], tile, color);
  const side = (s0, f0, s1, f1, outward) => {
    const [l, r] = [spot(s0, f0), spot(s1, f1)], foot = Math.min(ground([l[0], l[2]]), ground([r[0], r[2]])) - 0.8;
    face([[l[0], foot, l[2]], [r[0], foot, r[2]], r, l], outward, 'blank', CONCRETE);
  };
  const { walk } = COURT, front = [ahead[0], 0, ahead[1]];
  for (let i = 0; i < columns; i++) {
    const s0 = i / columns, s1 = (i + 1) / columns;
    flat(s0, s1, 0, walk, 'blank', WALK);
    side(s0, depth, s1, depth, front);
    if (depth === walk) continue;
    flat(s0, s1, walk, depth, 'blank', TARMAC);
    const [l, r] = [spot(s0, walk), spot(s1, walk)], low = [s0, s1].map(s => topAt(s, walk + 1e-3));
    if (l[1] - low[0] > 0.01) face([[l[0], low[0], l[2]], [r[0], low[1], r[2]], r, l], front, 'white', CONCRETE);
  }
  const parking = PARKING.find(({ long }) => depth >= walk + long);
  if (parking) for (let i = 0, count = Math.floor(length / parking.wide); i <= count; i++) {
    const s = (i + (length / parking.wide - count) / 2) * parking.wide / length, half = PAINT / length / 2;
    if (s > half && s < 1 - half) flat(s - half, s + half, walk + 0.1, walk + parking.long, 'white', LINE, 0.03);
  }
  for (const s of [0, 1]) for (const [near, far] of depth > walk ? [[0, walk], [walk + 1e-3, (walk + depth) / 2], [(walk + depth) / 2, depth]] : [[0, walk]]) side(s, near, s, far, [across[0] * (s * 2 - 1), 0, across[1] * (s * 2 - 1)]);
  return out.data(`town_forecourt_${index}`);
}

const SPECIAL = { temple, hall, mosque, canopy: (item, out, context, random) => canopy(item, out, context.ground, random) };
const SIGN_WIDTH = { hotel: 14, polis: 8, minyak: 9, restoran: 8, kedai: 6 };

/** buildTowns(ground, material) -> { material, meshes }: all town buildings as separate meshes for the material of buildResort(). */
export async function buildTowns(ground, material) {
  const { buildings, forecourts, island, height } = await planTowns(ground), items = new Map(buildings.map(item => [item.prism.name, item]));
  const meshes = raise(buildings.map(item => item.prism), height, (prism, context) => {
    const item = items.get(prism.name), random = randomFrom(prism.name);
    if (!item.special && !item.sign) return building(prism, context);
    const out = new Geometry();
    if (item.special) SPECIAL[item.special](item, out, context, random);
    if (item.sign) {
      const edge = frontOf(prism.loop, item.road), width = SIGN_WIDTH[item.sign];
      const y = item.special ? prism.top - 0.85 - (Math.min(width, edge.length * 0.9) / 7 - 0.8) / 2 : item.sign === 'hotel' ? prism.top + 1.6 : item.sign === 'polis' ? prism.top - 1.35 : prism.base + 3.95;
      signBoard(out, edge, item.sign, width, y, { hotel: -0.4, polis: 0.75 }[item.sign] ?? 0.2);
    }
    const extra = out.data(prism.name);
    return item.special ? extra : join(building(prism, context), extra);
  });
  forecourts.forEach((court, i) => meshes.push(pave(court, height, i)));
  if (island) meshes.push(islandBed(island));
  return { material, meshes };
}

function join(one, other) {
  const start = one.positions.length / 3, all = name => Float32Array.from([...one[name], ...other[name]]);
  return { name: one.name, positions: all('positions'), normals: all('normals'), uvs: all('uvs'), colors: all('colors'), indices: Uint32Array.from([...one.indices, ...Array.from(other.indices, i => i + start)]) };
}
