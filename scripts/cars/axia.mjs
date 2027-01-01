// What scripts/build-cars.mjs has to know about the original model of the Axia G.
/** Our material for each of the original's on the outside. Anything else belongs to the cabin and is left out. */
const kinds = {
  '00 - BODY': 'paint', '00 - PLASTIC BLACK': 'trim', '00 - TYRE': 'trim', '00 - BLACK GLOSSY': 'gloss', '00 - CHROME': 'chrome', '00 - RIMS': 'chrome',
  '00 - GOLD': 'chrome', 'Material #109.001': 'chrome', 'Material #110.001': 'chrome', '00 - WINDOW': 'glass', '00 - CLEAR GLASS': 'lens', '00 - RED GLASS': 'lens', 'high brake light': 'brake',
};
const wheelKinds = { tire: 'rubber', mat2: 'alloy', 'wheel-nut': 'alloy', 'Disk_D.png': 'disc', '00 - PLASTIC BLACK': 'gloss' };
// Dipped beam, small lamp and the strip below them. At the back the lamps stand in a red bowl behind the cover, around two boxes:
// the upper one is the indicator, the lower one the reverse lamp.
const lamps = {
  'kit.056': 'head', 'kit.019': 'head', 'kit.004': 'head', 'kit.057': 'head',
  'car.074': 'red', 'car.075': 'red', 'car.097': 'tail', 'car.111': 'tail',
  'car.082': 'reverse', 'car.083': 'reverse', 'car.110': 'reverse', 'car.112': 'reverse',
};
// Two single triangles and the lamp above the rear plate.
const leftOut = ['kit.061', 'kit.062', 'light_plate'];
const MIRRORS = ['car.041', 'car.042'];
const HANDLES = ['car.175', 'car.176', 'car.177', 'car.178'];
// They stand among the cabin's meshes, but close the gap between the side windows.
const PILLARS = ['car.025', 'car.026', 'car.028', 'car.029'];

/** The triangles that lie wholly below a height, or the others. */
const cutAt = (mesh, top, lower) => ({ ...mesh, indices: mesh.indices.filter((_, i) => {
  const first = i - i % 3;
  return [0, 1, 2].every(corner => mesh.positions[mesh.indices[first + corner] * 3 + 1] < top) === lower;
}) });
/** The third brake light is behind the rear window, which is not see-through here: it goes just in front of the glass. */
const highLamp = mesh => ({ ...cutAt(mesh, 1.2, false), material: 'high brake light', positions: mesh.positions.map((v, i) => i % 3 === 2 ? v - 0.022 : v) });
/** Away from the middle of the car, in metres. */
const moved = (mesh, by) => ({ ...mesh, positions: mesh.positions.map((v, i) => i % 3 ? v : v + Math.sign(v) * by) });
/** Every edge of a faceted mesh is a seam to the simplifier, which then takes nothing away. One normal for each corner undoes that. */
const FACETED = ['car.071', 'car.073', 'car.080', 'car.081', 'car.082', 'car.083', 'car.097', 'car.110', 'car.111', 'car.112'];
function smooth(mesh) {
  const sums = new Map(), normals = Float32Array.from(mesh.normals), spots = [];
  for (let v = 0; v < normals.length; v += 3) {
    const key = [0, 1, 2].map(d => Math.round(mesh.positions[v + d] * 1e4)).join(), sum = sums.get(key) ?? [0, 0, 0];
    sums.set(key, sum.map((n, d) => n + normals[v + d]));
    spots.push(key);
  }
  spots.forEach((key, v) => {
    const sum = sums.get(key), length = Math.hypot(...sum) || 1;
    normals.set(sum.map(n => n / length), v * 3);
  });
  return { ...mesh, normals };
}

// Round the fuel flap and the door handles the original bends the light on the flat panel beside a slit, which shows as jagged spots.
const SPOTS = [[0.74, 0.93, -1.16, -0.92], [0.82, 0.98, 0.06, 0.42], [0.89, 1.05, -0.86, -0.5]];
/** Gives such corners the direction of the faces round them that lie nearly level with their own. */
function mended(mesh) {
  const { positions: p, normals: n, indices } = mesh, faces = [], round = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => indices[i + k] * 3);
    if (!SPOTS.some(([low, high, back, front]) => p[a + 1] > low && p[a + 1] < high && p[a + 2] > back && p[a + 2] < front)) continue;
    const [u, v] = [b, c].map(to => [0, 1, 2].map(d => p[to + d] - p[a + d])), across = [0, 1, 2].map(d => u[(d + 1) % 3] * v[(d + 2) % 3] - u[(d + 2) % 3] * v[(d + 1) % 3]), size = Math.hypot(...across);
    if (!size) continue;
    const face = { first: i, across, unit: across.map(x => x / size), keys: [a, b, c].map(at => [0, 1, 2].map(d => Math.round(p[at + d] * 1e4)).join()) };
    faces.push(face);
    for (const key of face.keys) round.set(key, [...(round.get(key) ?? []), face]);
  }
  const positions = [...p], normals = [...n], corners = Uint32Array.from(indices), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const { first, unit, keys } of faces) keys.forEach((key, k) => {
    const at = indices[first + k] * 3;
    if (dot(unit, n.subarray(at, at + 3)) > 0.995) return;
    const sum = [0, 0, 0];
    for (const other of round.get(key)) if (dot(other.unit, unit) > 0.9) other.across.forEach((x, d) => { sum[d] += x; });
    const length = Math.hypot(...sum);
    corners[first + k] = positions.length / 3;
    positions.push(...p.subarray(at, at + 3));
    normals.push(...sum.map(x => x / length));
  });
  return { ...mesh, positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: corners };
}

export default {
  kinds, wheelKinds, lamps, leftOut,
  /** Material of the tires. */
  tire: 'tire', tireWidth: 0.175,
  /** The painted shell without the mirrors, and its published width. */
  shell: mesh => mesh.material === '00 - BODY' && !MIRRORS.includes(mesh.name), width: 1.62,
  // Brings the roof to the published height above larger tires than the original has.
  tall: 1.045,
  plate: mesh => mesh.material === 'Material #1456.001',
  // Badges and lamps keep more of their curves than usual; the roof and the sides are smooth enough to pay for it.
  // A high "bend" for the paint keeps reflections calm, at next to no cost. The other "bend" is for the wheels.
  levels: {
    full: { bend: 0.1, wheelError: 0.0007, kinds: {
      paint: { error: 0.0002, bend: 0.5 }, tail: { error: 0.0002, bend: 0.02 }, reverse: { error: 0.0002, bend: 0.02 }, trim: { error: 0.0004, bend: 0.012 },
      chrome: { error: 0.0002, bend: 0.02 }, head: { error: 0.0001, bend: 0.03 }, red: { error: 0.0002, bend: 0.02 }, lens: { error: 0.0003, bend: 0.02 },
    } },
    medium: { bend: 0.03, wheelError: 0.0022, kinds: { trim: { error: 0.0018, bend: 0.003 }, chrome: { error: 0.0004, bend: 0.015 }, head: { error: 0.0004, bend: 0.02 }, red: { error: 0.0008, bend: 0.01 }, tail: { error: 0.0005, bend: 0.005 }, reverse: { error: 0.0005, bend: 0.005 } } },
    low: { kinds: { paint: { error: 0.0015, bend: 0.4 }, trim: { error: 0.006, bend: 0.001 }, glass: { error: 0.003, bend: 0.01 }, chrome: { error: 0.003, bend: 0.002 }, head: { error: 0.002, bend: 0.005 }, tail: { error: 0.0025, bend: 0.002 }, reverse: { error: 0.0025, bend: 0.002 } } },
  },
  split(original) {
    const mesh = { ...original, name: original.name.replace(/^\w+\.Axia\./, 'car.').replace(/^Axia_\w+\./, 'kit.') };
    if (mesh.path.includes('/COCKPIT_') && !PILLARS.includes(mesh.name)) return [];
    // One mesh holds the covers of the rear lamps and the third brake light.
    if (mesh.material === '00 - RED GLASS') return [cutAt(mesh, 1.2, true), highLamp(mesh)];
    // The nuts would stand out further than the tires.
    if (mesh.material === 'wheel-nut') return [moved(mesh, -0.012)];
    // Corners shared with the red cover would keep the simplifier from touching this one.
    if (mesh.name === 'car.200') return [moved(mesh, 0.0005)];
    if (mesh.material === '00 - BODY' && !HANDLES.includes(mesh.name)) return [mended(mesh)];
    if (FACETED.includes(mesh.name)) return [smooth(mesh)];
    return [mesh];
  },
};
