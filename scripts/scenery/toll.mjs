// The "Genting Highlands Entry" toll plaza across the climb, after photos of 2026, and the wall between it and the toll-free way down. The barrier arms move, so TollGates.tsx draws them.
// In its own frame x runs to the left of a driver going up, y up from the pavement, z back down the road, towards that driver.
import { Vector3 } from 'three';
import { climbFrame, climbLegs, climbSurfaceAt } from '../../components/game/environment/climb.ts';
import { ARMS, downAt, ISLAND, ISLANDS, MEDIAN, MEDIAN_HALF, medianAt, PLAZA, PLAZA_REACH, plazaExtra, TOLL, TOLL_ARMS, TOLL_LANES } from '../../components/game/environment/toll.ts';
import { Mesh, putTwinLamp, UP, WHITE } from './roadside.mjs';

const STEEL = [0.09, 0.1, 0.115], NAVY = [0.035, 0.055, 0.2], SILVER = [0.72, 0.74, 0.77], GREY = [0.36, 0.38, 0.4], RED = [0.72, 0.03, 0.03], ORANGE = [0.95, 0.2, 0.03], LAMP = [0.05, 0.12, 0.8], YELLOW = [0.9, 0.5, 0.02], WEATHERED = [0.34, 0.33, 0.31], PAPER = [0.92, 0.92, 0.9];
/** Canopy: underside, height of its front, and ends along the road, from the toll. */
const CANOPY = { under: 5.6, front: 1.5, from: -5.2, to: 5.2 };
/** Concrete pavement along the road, from the toll, and how far it lies above the asphalt. */
const SLAB = [-27, 21], LIFT = 0.025;

/** Islands across the road, from the left: { x, half } in the plaza's frame. The outer two are kerbs at the edge of the pavement. */
export const TOLL_ISLANDS = [
  { x: (PLAZA.left + TOLL_LANES[0].from) / 2 + 0.05, half: 0.4 },
  ...TOLL_LANES.slice(1).map(({ from }) => ({ x: from + ISLAND / 2, half: ISLAND / 2 - 0.12 })),
  { x: (PLAZA.right + TOLL_LANES.at(-1).to) / 2 - 0.05, half: 0.4 },
];

/** The plaza's frame and the height of the pavement in it. */
export function tollFrame() {
  const { point, right, tangent } = climbFrame(TOLL.distance), back = tangent.clone().setY(0).normalize().negate();
  const heightAt = (x, z) => {
    const px = point.x + right.x * x + back.x * z, pz = point.z + right.z * x + back.z * z, [leg] = climbLegs(px, pz, 64);
    return climbSurfaceAt(leg.distance, px, pz);
  };
  return { origin: point, x: right, z: back, heightAt, at: (x, y, z) => new Vector3(point.x + right.x * x + back.x * z, heightAt(x, z) + y, point.z + right.z * x + back.z * z) };
}

/** buildToll(uv) -> { drawn, solid, lamps, floods }: the plaza as one mesh around the roadside texture, the boxes a car runs into, its street lamps and the lamps under its roof. */
export function buildToll(uv) {
  const frame = tollFrame(), mesh = new Mesh(uv), solid = new Mesh(uv), { at } = frame;
  // Mesh.box wants a right-handed frame, seen from the front; "across" is a driver's right.
  const across = frame.x.clone().negate();
  const box = ([x0, x1], y, [z0, z1], tile, color, options, target = mesh) => {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, half = Math.abs(x1 - x0) / 2, depth = Math.abs(z1 - z0) / 2;
    target.box({ origin: at(x, 0, z), x: across, z: frame.z }, [-half, half], y, [-depth, depth], tile, color, options);
  };
  const plain = (x, y, z, color, options) => box(x, y, z, 'white', color, options);
  const about = (x, half) => [x - half, x + half];
  /** An upright picture for drivers going up. */
  const board = (x, half, [y0, y1], z, face) => {
    const origin = at(x, 0, z), p = (a, b) => origin.clone().addScaledVector(across, a).addScaledVector(UP, b), normal = frame.z.clone().addScaledVector(UP, 0.7).normalize();
    mesh.quad([p(-half, y0), p(half, y0), p(half, y1), p(-half, y1)], face, WHITE, undefined, Array(4).fill(normal));
  };
  const flat = (points, y, tile, color, part) => mesh.quad(points.map(([x, z]) => at(x, y, z)), tile, color, part);

  // Concrete from the approach to the end of the plaza, in bays, inside the edge lines.
  const BAY = 4, start = -SLAB[0], end = -SLAB[1], edge = z => [3.4 + plazaExtra(TOLL.distance - z, 1), medianAt(TOLL.distance - z) + MEDIAN_HALF + 0.1];
  for (let z = start; z > end; z -= BAY) {
    const next = Math.max(end, z - BAY), rows = [z, next].map(edge), count = 12;
    for (let i = 0; i < count; i++) {
      const x = (row, k) => rows[row][0] + (rows[row][1] - rows[row][0]) * k / count, tone = 0.95 + ((i * 7 + z * 3) % 5 + 5) % 5 * 0.012;
      flat([[x(0, i), z], [x(0, i + 1), z], [x(1, i + 1), next], [x(1, i), next]], LIFT, 'tollSlab', [tone, tone, tone]);
    }
  }

  const front = -ISLANDS.from, rear = -ISLANDS.to, last = TOLL_ISLANDS.length - 1;
  TOLL_ISLANDS.forEach(({ x, half }, i) => {
    const outer = i === 0 || i === last, wide = i < 3;
    // Striped kerb around a concrete top.
    for (let z = front - 1.4; z > rear; z -= 2.2) box(about(x, half), [-0.1, 0.18], [z, Math.max(rear, z - 2.2)], 'tollKerb', WHITE, { skip: 'top bottom' });
    flat([[x + half, front - 1.4], [x - half, front - 1.4], [x - half, rear], [x + half, rear]], 0.18, 'concrete', [0.95, 0.95, 0.92]);
    if (!outer) {
      // A sloping block with chevrons takes the first hit, with a blue lamp on top.
      const nose = [[front, 0], [front - 0.45, 1], [front - 1.5, 1]].map(([z, y]) => [z, y * 0.95]), side = s => nose.map(([z, y]) => at(x + s * half, y, z)), [l, r] = [side(1), side(-1)];
      mesh.quad([l[0], r[0], r[1], l[1]], 'tollNose', WHITE);
      mesh.quad([l[1], r[1], r[2], l[2]], 'white', [0.9, 0.42, 0.05]);
      const foot = s => at(x + s * half, -0.05, front - 1.5);
      mesh.quad([foot(1), l[0], l[1], l[2]], 'tollKerb', WHITE);
      mesh.quad([r[0], foot(-1), r[2], r[1]], 'tollKerb', WHITE);
      mesh.quad([foot(-1), foot(1), l[2], r[2]], 'white', STEEL);
      plain(about(x, 0.09), [0.95, 1.2], [front - 0.8, front - 0.62], LAMP);
      // Hatching guides cars apart ahead of the island.
      const tip = front + 13, w = half + 0.15;
      flat([[x + w, front], [x - w, front], [x - 0.12, tip], [x + 0.12, tip]].toReversed(), LIFT + 0.02, 'white', PAPER);
      for (let k = 0; k < 9; k++) {
        const z0 = front + 0.25 + k * 1.2, z1 = z0 + 0.8, inner = z => Math.max(0.02, w - (w - 0.12) * (z - front) / 13 - 0.17);
        flat([[x + inner(z1), z1], [x - inner(z1), z1], [x - inner(z0), z0], [x + inner(z0), z0]], LIFT + 0.035, 'white', RED);
      }
      if (i < 3) for (let k = 0; k < 5; k++) {
        const z = front + 0.7 + k * 0.8;
        plain(about(x, 0.045), [0, 0.85], [z - 0.045, z + 0.045], ORANGE, { skip: 'bottom' });
        plain(about(x, 0.05), [0.5, 0.62], [z - 0.05, z + 0.05], WHITE, { skip: 'bottom top' });
      }
      box(about(x, half), [-0.3, 0.95], [front, front - 1.5], 'white', WHITE, {}, solid);
    }
    // Low rails and unmanned terminals; the special lanes share one cabin.
    const rail = outer ? 0 : half - 0.12;
    for (const s of outer ? [0] : [-1, 1]) for (const y of [0.45, 0.75]) plain(about(x + s * rail, 0.04), [y, y + 0.1], [front - 2.6, rear + 0.4], GREY);
    for (const z of [front - 2.6, 0, rear + 0.4]) plain(about(x, outer ? 0.05 : half - 0.1), [0.15, 0.85], [z - 0.05, z + 0.05], GREY);
    if (i === 1) {
      plain(about(x, half - 0.05), [0.18, 1.1], [1.6, -1.2], STEEL);
      plain(about(x, half - 0.09), [1.1, 2.15], [1.56, -1.16], [0.16, 0.2, 0.23]);
      plain(about(x, half), [2.15, 2.4], [1.7, -1.3], STEEL);
    } else if (!outer) {
      plain(about(x - 0.35, 0.22), [0.18, 1.45], [3.2, 2.6], NAVY);
      plain(about(x - 0.35, 0.17), [1.1, 1.32], [3.22, 3.19], [0.55, 0.02, 0.02]);
      plain(about(x + 0.3, 0.04), [0.18, 2.2], [1.1, 1.02], STEEL);
      plain(about(x + 0.3, 0.13), [2.1, 2.3], [1.35, 0.95], GREY);
    }
    if (i > 1 && !outer) {
      plain(about(x, 0.05), [0.9, 1.3], [front - 1.3, front - 1.4], STEEL);
      board(x, 0.4, [1.3, 2.9], front - 1.27, 'tollIsland');
      board(x, 0.4, [2.95, 3.75], front - 1.27, i % 2 ? 'limit20' : 'height21');
      plain(about(x, 0.4), [1.3, 3.75], [front - 1.29, front - 1.34], GREY);
    }
    box(about(x, half), [-0.3, 0.95], [front - 1.4, rear], 'white', WHITE, {}, solid);
    // Every second island carries the canopy, in two rows.
    if (outer || i % 2) for (const z of [3.9, -3.9]) {
      plain(about(x, 0.17), [0.15, CANOPY.under + 0.6], [z + 0.17, z - 0.17], STEEL, { skip: 'top bottom' });
      if (outer || wide) box(about(x, 0.17), [-0.3, 3], [z + 0.17, z - 0.17], 'white', WHITE, {}, solid);
    }
  });
  for (const { hinge } of TOLL_ARMS) {
    plain(about(hinge, 0.19), [0.15, 1.15], [-ARMS + 0.2, -ARMS - 0.2], NAVY);
  }

  TOLL_LANES.forEach(({ from, to, wide }) => {
    const x = (from + to) / 2, half = (from - to) / 2;
    plain(about(x, 0.36), [CANOPY.under - 0.68, CANOPY.under], [-CANOPY.from - 0.25, -CANOPY.from - 0.35], STEEL);
    board(x, 0.32, [CANOPY.under - 0.66, CANOPY.under - 0.02], -CANOPY.from - 0.24, 'tollArrow');
    if (wide) return;
    // A portal of round pipe with the banner, and the height bar below it. The chase camera passes between the two.
    const z = 5.4, y = 4.72, r = 0.07, post = half + 0.22, bend = 0.35;
    const pipe = [[-post, 0.15], [-post, y - bend], [-post + bend * 0.3, y - bend * 0.3], [-post + bend, y], [post - bend, y], [post - bend * 0.3, y - bend * 0.3], [post, y - bend], [post, 0.15]].map(([a, b]) => at(x + a, b, z));
    mesh.tube(pipe, pipe.map(() => r), 6, 'white', STEEL, frame.z);
    board(x, half - 0.05, [3.92, 4.88], z + 0.09, 'tollBanner');
    plain(about(x, half - 0.05), [3.92, 4.88], [z + 0.085, z + 0.05], NAVY);
    const parts = 8;
    for (let k = 0; k < parts; k++) plain(about(x - half + (k + 0.5) * half * 2 / parts, half / parts), [2.3, 2.38], [z + 0.04, z - 0.04], k % 2 ? WHITE : RED);
    for (const a of [-1, 1]) plain(about(x + a * (half - 0.4), 0.012), [2.38, 3.95], [z + 0.012, z - 0.012], STEEL);
  });

  // Canopy: flat roof on a dark steel truss, a silver tube along both fronts and the lettered panel.
  const left = PLAZA.left + 0.9, right = PLAZA.right - 0.4, { under, front: tall } = CANOPY, level = at(0, 0, 0).y, over = { origin: new Vector3(frame.origin.x, level, frame.origin.z), x: across, z: frame.z };
  const beam = (x, y, z, color, options) => mesh.box(over, [-Math.max(...x), -Math.min(...x)], y, [Math.min(...z), Math.max(...z)], 'white', color, options);
  beam([left, right], [under + 0.95, under + 1.1], [4.9, -4.9], [0.5, 0.52, 0.55]);
  for (const z of [4.4, 1.5, -1.5, -4.4]) for (const y of [0.05, 0.8]) beam([left, right], [under + y, under + y + 0.12], [z + 0.06, z - 0.06], STEEL);
  for (let x = left; x >= right; x -= (left - right) / 17) {
    beam([x - 0.05, x + 0.05], [under + 0.06, under + 0.18], [4.6, -4.6], STEEL);
    beam([x - 0.05, x + 0.05], [under + 0.1, under + 0.9], [4.45, 4.35], STEEL, { skip: 'top bottom' });
    beam([x - 0.05, x + 0.05], [under + 0.1, under + 0.9], [-4.35, -4.45], STEEL, { skip: 'top bottom' });
  }
  const high = (x, y, z) => over.origin.clone().addScaledVector(frame.x, x).addScaledVector(UP, y).addScaledVector(frame.z, z);
  for (const z of [-CANOPY.from - 0.3, -CANOPY.to + 0.3]) {
    const r = tall / 2, middle = under + r, ends = [0, 0.12, 0.35, 0.75], radii = [0.05, 0.4, 0.64, r], count = 14;
    const centres = [...ends.map(e => left + 0.75 - e), ...Array.from({ length: count - 1 }, (_, k) => left - (left - right) * (k + 1) / count), ...ends.toReversed().map(e => right - 0.75 + e)];
    mesh.tube(centres.map(x => high(x, middle, z)), [...radii, ...Array(count - 1).fill(r), ...radii.toReversed()], 12, 'tollClad', SILVER, UP);
  }
  // White lamps under the roof, over every lane, burn all night. nightLights.ts knows them by their pure white, and paints their light.
  const floods = [];
  for (const { from, to } of TOLL_LANES) for (const z of [4.95, 0.6, -3.4]) {
    const x = (from + to) / 2;
    // A shallow tray: its glass from below, and the edge that drivers see.
    const [y, back, near] = [under - 0.02, z - 0.2, z + 0.2], glass = (...corners) => mesh.quad(corners.map(([side, up, along]) => high(x + side, up, along)), 'white', WHITE);
    glass([0.7, y - 0.06, back], [-0.7, y - 0.06, back], [-0.7, y - 0.06, near], [0.7, y - 0.06, near]);
    glass([0.7, y - 0.06, near], [-0.7, y - 0.06, near], [-0.7, y + 0.06, near], [0.7, y + 0.06, near]);
    floods.push(high(x, under - 0.08, z));
  }
  const PANEL = 13, panelAt = (left + right) / 2 + 1, face = -CANOPY.from + 0.55;
  beam([panelAt - PANEL, panelAt + PANEL], [under - 0.05, under + tall + 0.05], [face, face - 0.7], [0.8, 0.82, 0.85]);
  const sign = (x, half, y0, y1, z, tile) => mesh.quad([high(x + half, y0, z), high(x - half, y0, z), high(x - half, y1, z), high(x + half, y1, z)], tile, WHITE, undefined, Array(4).fill(frame.z.clone().addScaledVector(UP, 0.7).normalize()));
  sign(panelAt, PANEL, under - 0.05, under + tall + 0.05, face + 0.01, 'tollName');
  const special = (TOLL_LANES[0].from + TOLL_LANES[1].to) / 2;
  beam([special - 2.6, special + 2.6], [under + 0.3, under + 1.2], [face, face - 0.5], [0.02, 0.2, 0.1]);
  sign(special, 2.6, under + 0.3, under + 1.2, face + 0.01, 'tollSpecial');
  beam([panelAt - 1, panelAt + 9], [under - 0.95, under - 0.1], [face - 0.2, face - 0.4], [0.02, 0.02, 0.022]);
  sign(panelAt + 4, 5, under - 0.95, under - 0.1, face - 0.19, 'tollLed');
  buildDivider(mesh, solid);
  return { drawn: mesh.data(), solid: solid.data(), lamps: mesh.lamps, floods };
}

/** Length of one block of the dividing wall, and where its yellow blocks end and its striped ones begin, from the toll. */
const BLOCK = 2, YELLOW_UNTIL = -17, STRIPED_FROM = 27;
/** Lamp posts on the wall, from the toll. */
const LAMPS = [-49, -21, 25, 53, 81];

/** The wall between the plaza and the way down, the hatching ahead of both its ends, and the yellow bars that slow cars coming down. */
function buildDivider(mesh, solid) {
  const at = (along, x, y) => {
    const d = TOLL.distance + along, { point, right } = climbFrame(d), px = point.x + right.x * x, pz = point.z + right.z * x;
    return new Vector3(px, climbSurfaceAt(d, px, pz) + y, pz);
  };
  const middle = along => medianAt(TOLL.distance + along), count = Math.round((MEDIAN.to - MEDIAN.from) / BLOCK), length = (MEDIAN.to - MEDIAN.from) / count;
  /** One closed piece whose cross-section [aside, height] runs up the left side and down the right. */
  const piece = (target, a, b, section, tile, color, ends = true) => {
    const [near, far] = [a, b].map(along => section.map(([x, y]) => at(along, middle(along) + x, y))), n = section.length;
    // Nobody sees the underside, but what cars run into is closed.
    for (let i = 0; i < (target === solid ? n : n - 1); i++) { const k = (i + 1) % n; target.quad([far[i], near[i], near[k], far[k]], tile, color); }
    const half = ends ? n / 2 : 0;
    for (let i = 0; i + 1 < half; i++) {
      target.quad([near[i], near[n - 1 - i], near[n - 2 - i], near[i + 1]], 'white', color);
      target.quad([far[n - 1 - i], far[i], far[i + 1], far[n - 2 - i]], 'white', color);
    }
  };
  const H = MEDIAN_HALF, blockOf = tall => [[H, -0.1], [H, 0.16], [0.15, 0.45], [0.1, tall], [-0.1, tall], [-0.15, 0.45], [-H, 0.16], [-H, -0.1]];
  const WALL = [[0.16, -0.1], [0.14, 0.95], [-0.14, 0.95], [-0.16, -0.1]];
  for (let i = 0; i < count; i++) {
    const a = MEDIAN.from + i * length, b = a + length, wall = a >= YELLOW_UNTIL && b <= STRIPED_FROM;
    if (wall) piece(mesh, a, b, WALL, 'concrete', WEATHERED, false);
    else if (a < 0) piece(mesh, a + 0.02, b - 0.02, blockOf(0.85), 'white', YELLOW.map(v => v * (i % 3 ? 1 : 0.93)));
    else piece(mesh, a + 0.02, b - 0.02, blockOf(0.85), 'tollKerb', WHITE);
    // Taller than it looks, so no car climbs over.
    piece(solid, a, b, [[H, -0.3], [H, 1.4], [-H, 1.4], [-H, -0.3]], 'white', WHITE);
  }
  // Double-armed lamps along its middle.
  for (const along of LAMPS) {
    const { right, tangent } = climbFrame(TOLL.distance + along);
    putTwinLamp(mesh, at(along, middle(along), 0.6), right, tangent);
  }
  const flat = (corners, y, color) => mesh.quad(corners.map(([along, x]) => at(along, x, y)), 'white', color);
  // White-edged red hatching parts the two ways where the road opens, and closes behind the wall.
  for (const [tip, end] of [[PLAZA_REACH.from - TOLL.distance + 1, MEDIAN.from + 26], [PLAZA_REACH.to - TOLL.distance - 1, MEDIAN.to - 22]]) {
    const steps = 48, place = k => tip + (end - tip) * k / steps, half = k => 0.12 + 1.15 * Math.min(1, k / 20) * Math.min(1, (steps - k) / 14 + 0.35);
    // Corners run anticlockwise from above, whichever way the hatching points.
    const strip = (k0, k1, w0, w1, y, color) => {
      const corners = [[place(k0), middle(place(k0)) + w0], [place(k0), middle(place(k0)) - w0], [place(k1), middle(place(k1)) - w1], [place(k1), middle(place(k1)) + w1]];
      flat(end > tip ? corners : corners.toReversed(), y, color);
    };
    for (let k = 0; k < steps; k++) {
      strip(k, k + 1, half(k), half(k + 1), LIFT + 0.01, PAPER);
      if (k > 1 && k < steps - 1) strip(k + 0.2, k + 0.75, half(k) - 0.11, half(k) - 0.11, LIFT + 0.025, RED);
    }
  }
  for (let i = 0; i < 14; i++) {
    const a = 28 + i * 2, x = downAt(TOLL.distance + a);
    flat([[a, x + 2.9], [a, x - 2.9], [a + 0.3, x - 2.9], [a + 0.3, x + 2.9]], LIFT, YELLOW);
  }
}
