// What scripts/build-cars.mjs has to know about the original model of the Saga.
/** Our material for each of the original's on the outside. Anything else belongs to the cabin and is left out. */
const kinds = {
  '00 - BODY': 'paint', '00 - PLASTIC BLACK': 'trim', '00 - TYRE': 'trim', '00 - BLACK GLOSSY': 'gloss', '00 - CHROME': 'chrome', '00 - GOLD': 'chrome',
  '00 - RED': 'red', '00 - RED GLASS': 'lens', '00 - CLEAR GLASS': 'lens', '00 - WINDOW': 'glass', '00 - RIMS': 'red', '00 - INTERIOR GREY': 'trim', mirror1: 'chrome', mirror2: 'chrome',
};
const wheelKinds = { rim1: 'alloy', inner_rim1: 'gloss', wheel_black: 'gloss', '00 - RIMS': 'alloy', rotor: 'disc', 'Material #1445': 'rubber' };
const lamps = {
  // Headlights: dark housing, lit reflector. Below them the daytime lights in the bumper.
  'MC2.352': 'gloss', 'MC2.353': 'gloss', 'MC2.350': 'head', 'MC2.351': 'head', 'MC2.013': 'head', 'MC2.021': 'head',
  ...Object.fromEntries([354, 355, 356, 357, 358, 359, 360, 361, 362, 363, 366, 367, 368, 369, 370].map(n => [`MC2.${n}`, 'head'])),
  // Rear lamps: the covers are clear here, so what lies behind them is red.
  'MC2.263': 'red', 'MC2.285': 'red', 'MC2.264': 'red', 'MC2.286': 'red', 'MC2.268': 'red', 'MC2.290': 'red', 'MC2.270': 'red', 'MC2.292': 'red',
  'MC2.265': 'tail', 'MC2.287': 'tail', 'MC2.266': 'tail', 'MC2.288': 'tail', 'MC2.267': 'tail', 'MC2.289': 'tail', 'MC2.269': 'reverse', 'MC2.291': 'reverse',
  'MC2.272': 'brake',
};
// The second of two equal covers on the mirrors, the drums of the rear brakes (all four wheels have discs here), and
// what lies right behind the windows: their black edges. In the simple car it would poke through.
const leftOut = ['MC2.012', 'MC2.017', 'rotorLR_drum', 'rotorRR_drum', 'MC2.024', 'MC2.025', 'MC2.087', 'MC2.30', 'MC2.31', 'MC2.320', 'MC2.321', 'MC2.322'];

// The wheelbase of the original is too long and the ends are too short: past the wheel arches it is drawn out again.
const ARCH = 0.37, ENDS = [{ from: 1.385 + ARCH, side: 1, more: 0.166 }, { from: -1.315 - ARCH, side: -1, more: 0.154 }];
function drawnOut(mesh) {
  const positions = Float32Array.from(mesh.positions), normals = Float32Array.from(mesh.normals);
  for (let z = 2; z < positions.length; z += 3) for (const { from, side, more } of ENDS) {
    const past = (positions[z] - from) * side;
    if (past <= 0) continue;
    positions[z] += side * more * past * past;
    normals[z] /= 1 + 2 * more * past;
  }
  return { ...mesh, positions, normals };
}

/** The third brake light is behind the rear window, which is not see-through here: it goes just in front of the glass. */
const HIGH_LAMP = 'MC2.272';
const outOfWindow = mesh => ({ ...mesh, positions: mesh.positions.map((v, i) => i % 3 === 2 ? v - 0.02 : v) });

/** Only the edges of the roof lining, above the doors. */
const LINING = ['MC2.011', 'MC2.044'];
const edges = mesh => ({ ...mesh, indices: mesh.indices.filter((_, i) => {
  const corners = [0, 1, 2].map(n => mesh.indices[i - i % 3 + n] * 3);
  return corners.some(v => Math.abs(mesh.positions[v]) > 0.5) && corners.every(v => Math.abs(mesh.positions[v + 2] + 0.35) < 0.9);
}) });

/** The strips beside the windscreen lie flat on the paint, which would show through them. */
const raised = mesh => ({ ...mesh, positions: mesh.positions.map((value, i) => value + mesh.normals[i] * 0.002) });

/** Without the cabin one could look in at the gap before one front door and out at the other: a black sheet behind each gap. */
const behindDoorGap = [0.7, -0.7].map((x, i) => ({
  name: `door gap ${i}`, path: '', material: '00 - TYRE', indices: Uint32Array.of(0, 1, 2, 0, 2, 3),
  positions: Float32Array.of(x, 0.4, 0.8, x, 0.4, 0.98, x, 0.85, 0.98, x, 0.85, 0.8), normals: Float32Array.from({ length: 12 }, (_, n) => n % 3 ? 0 : Math.sign(x)),
}));

/** The large band of the rear lamps keeps the edges of its prisms: they sparkle. */
const PRISMS = ['MC2.267', 'MC2.289'];
/**
 * The grilles, badges and lamps are thousands of flat little faces, and an edge between two of them never goes away.
 * One normal for each corner, in which large faces count most, looks the same and can be simplified.
 */
function soft(mesh) {
  const { positions, normals, indices } = mesh, key = v => `${Math.round(positions[v * 3] * 1e4)},${Math.round(positions[v * 3 + 1] * 1e4)},${Math.round(positions[v * 3 + 2] * 1e4)}`;
  const keys = Array.from({ length: positions.length / 3 }, (_, v) => key(v)), sums = new Map(), result = Float32Array.from(normals);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(corner => indices[i + corner] * 3), side = (from, to) => [0, 1, 2].map(d => positions[to + d] - positions[from + d]);
    const [ux, uy, uz] = side(a, b), [vx, vy, vz] = side(a, c), area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (const v of [a, b, c]) {
      const sum = sums.get(keys[v / 3]) ?? [0, 0, 0];
      sums.set(keys[v / 3], sum.map((value, d) => value + normals[v + d] * area));
    }
  }
  keys.forEach((at, v) => {
    const sum = sums.get(at) ?? [0, 0, 0], length = Math.hypot(...sum);
    if (length > 1e-12) result.set(sum.map(value => value / length), v * 3);
  });
  return { ...mesh, normals: result };
}

export default {
  kinds, wheelKinds, lamps, leftOut,
  /** Material of the tires. */
  tire: 'Material #1445', tireWidth: 0.185,
  /** The painted shell without the mirrors, and its published width. */
  shell: mesh => mesh.material === '00 - BODY' && !mesh.name.startsWith('MC2.026'), width: 1.689, tall: 0.95,
  plate: mesh => mesh.material === 'Material #1456.001',
  levels: {
    full: { kinds: { paint: { error: 0.00015, bend: 0.4 }, trim: { error: 0.0008, bend: 0.005 } } },
    low: {
      wheelError: 0.013, bend: 0.0004,
      kinds: {
        chrome: { error: 0.006, bend: 0.0008 }, red: { error: 0.01, bend: 0 }, lens: { error: 0.014, bend: 0 },
        trim: { error: 0.018, bend: 0.0002 }, head: { error: 0.003, bend: 0 }, tail: { error: 0.004, bend: 0 }, reverse: { error: 0.004, bend: 0 },
      },
    },
  },
  split(mesh) {
    const name = mesh.name.replace(/^\w+\.\w+\./, '');
    if (mesh.path.includes('/WHEEL_')) return [mesh];
    // The cabin, except for the door frames and the roof lining: they close the gaps round the doors.
    if (mesh.path.includes('/COCKPIT') && !['MC2.146', ...LINING].includes(name)) return [];
    const whole = drawnOut({ ...mesh, name }), outer = ['paint', 'glass'].includes(kinds[mesh.material]) || PRISMS.includes(name) ? whole : soft(whole);
    const result = ['MC2.061', 'MC2.062'].includes(name) ? raised(outer) : name === HIGH_LAMP ? outOfWindow(outer) : LINING.includes(name) ? edges(outer) : outer;
    return name === 'MC2.146' ? [result, ...behindDoorGap] : [result];
  },
};
