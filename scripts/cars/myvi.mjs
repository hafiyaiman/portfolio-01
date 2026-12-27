// What scripts/build-cars.mjs has to know about the original model of the Myvi.
/** Our material for each of the original's on the outside. Anything else belongs to the cabin and is left out. */
const kinds = {
  '00 - BODY': 'paint', '00 - PLASTIC BLACK': 'trim', '00 - BLACK GLOSSY': 'gloss', '00 - CHROME': 'chrome', '00 - CHROME GREEN': 'chrome',
  '00 - RED': 'red', DARKGLASS: 'glass', ext_glass: 'glass', '00 - CLEAR GLASS': 'lens', blackredlight: 'red',
  chromelight: 'chrome', ext_alulight: 'chrome', refract: 'lens', '00 - TYRE': 'trim', bawah: 'trim', grils: 'trim', ekzos: 'chrome',
  extwhiteplastic: 'gloss', mirror1: 'chrome', mirror2: 'chrome', brakepad: 'gloss',
};
const wheelKinds = { rimchrome: 'alloy', extwhiteplastic: 'alloy', rimglossy: 'gloss', CAR_BrakeDisk: 'disc', CAR_TYRE: 'rubber' };
const lamps = {
  // The three middle cells of the headlight and the upright daytime lights in the bumper.
  'part.239': 'head', 'part.240': 'head', 'part.249': 'head', 'part.347': 'head',
  REFRACTREAR: 'tail', 'part.148': 'tail', 'plane.001': 'tail', 'part.134': 'reverse',
};
const leftOut = [
  // Second covers right in front of the headlight cells, the mirrors' indicators and the third brake light; bulbs.
  'refract', 'part.048', 'part.057', 'plane.002', 'brake_', 'turn_lr', 'turn_rr', 'reverse', 'part.028', 'part.006',
  // Black borders behind the glass.
  'part.009', 'part.060',
  // The original plates with their holder.
  'numplate', 'AOKAOK',
  // Parts of the dashboard and the seats.
  'part.021', 'part.029', 'part.037', 'part.038', 'part.040', 'part.051', 'mirror_mid', 'Circle', 'GEO_controls', 'Plane_011', 'int_model',
  'single-card', 'speed_mid', 'tach_max', 'z45100', '72_002',
];

/** Mesh names begin with the same long words; only the end tells them apart. */
const short = name => name.replace(/^.*_2017\./, 'part.').replace(/^.*_Plane\./, 'plane.');
/** Parts of the cabin that close the wheel wells and the gaps of the doors, and where they are needed. */
const closing = { 'part.036': () => true, 'part.140': (x, y, z) => Math.abs(x) > 0.5 && y < 0.8 && z > 0.8 };
/** The lining of the inside goes on under the roof, where simpler cars would show it. */
const lining = (x, y) => y < 1.05;
const only = (mesh, wanted) => ({ ...mesh, indices: mesh.indices.filter((_, i) => wanted(...mesh.positions.subarray(mesh.indices[i - i % 3] * 3, mesh.indices[i - i % 3] * 3 + 3))) });

/** Outlines, seen from behind (distance from the middle, height), of the clear parts of the rear lamp covers. The rest of a cover is red. */
const rearWindows = [
  [[0.405, 0.976], [0.405, 0.988], [0.57, 1.025], [0.57, 0.976]],
  [[0.59, 0.988], [0.59, 1.03], [0.695, 1.038], [0.718, 1.024], [0.728, 0.995], [0.728, 0.972], [0.684, 0.972]],
  [[0.682, 0.905], [0.682, 0.972], [0.728, 0.972], [0.728, 0.905]],
  [[0.59, 0.864], [0.59, 0.905], [0.728, 0.905], [0.722, 0.882], [0.705, 0.864]],
];
/** Behind the outermost strip of a headlight cover there is only the painted wing. */
const frontWindows = [[[0, 0], [0, 2], [0.797, 2], [0.797, 0]]];

/** Cuts a mesh along the outlines, on both sides of the car: what lies within them, and the rest. */
function cut(mesh, outlines) {
  const corner = v => [...mesh.positions.subarray(v * 3, v * 3 + 3), ...mesh.normals.subarray(v * 3, v * 3 + 3)];
  const within = [], rest = [], put = (list, shape) => { for (let i = 2; i < shape.length; i++) list.push(shape[0], shape[i - 1], shape[i]); };
  for (let t = 0; t < mesh.indices.length; t += 3) {
    let left = [Array.from(mesh.indices.subarray(t, t + 3), corner)];
    for (const outline of outlines) {
      const next = [];
      for (const shape of left) {
        let inside = shape;
        for (let e = 0; e < outline.length && inside.length; e++) {
          const [a, b] = [outline[e], outline[(e + 1) % outline.length]];
          // Above zero on the inner side: the outlines run clockwise.
          const side = ([x, y]) => (b[1] - a[1]) * (Math.abs(x) - a[0]) - (b[0] - a[0]) * (y - a[1]);
          const kept = [], off = [];
          inside.forEach((p, i) => {
            const q = inside[(i + 1) % inside.length], from = side(p), to = side(q);
            (from >= 0 ? kept : off).push(p);
            if (from >= 0 !== to >= 0) {
              const middle = p.map((value, d) => value + (q[d] - value) * from / (from - to));
              kept.push(middle);
              off.push(middle);
            }
          });
          if (off.length > 2) next.push(off);
          inside = kept.length > 2 ? kept : [];
        }
        put(within, inside);
      }
      left = next;
    }
    for (const shape of left) put(rest, shape);
  }
  return [within, rest].map(list => ({
    ...mesh, positions: Float32Array.from(list.flatMap(p => p.slice(0, 3))), normals: Float32Array.from(list.flatMap(p => p.slice(3))), indices: Uint32Array.from(list.keys()),
  }));
}

/** One normal for each place. The converter cannot simplify across the many hard edges of the tires' grooves and the rear lamps' cells. */
function soft(mesh) {
  const sums = new Map(), keys = [], normals = new Float32Array(mesh.normals.length);
  for (let v = 0; v < normals.length; v += 3) {
    const key = mesh.positions.subarray(v, v + 3).map(value => Math.round(value * 5000)).join(), sum = sums.get(key) ?? [0, 0, 0];
    sums.set(key, sum.map((value, d) => value + mesh.normals[v + d]));
    keys.push(key);
  }
  keys.forEach((key, v) => {
    const sum = sums.get(key), length = Math.hypot(...sum) || 1;
    normals.set(sum.map(value => value / length), v * 3);
  });
  return { ...mesh, normals };
}

/** Small lettering and the ribs in the rear lamps, whose hard edges would cost simple cars more than their doors. */
const fine = { 'part.123': 0, 'part.134': 0, 'part.005': 0, 'part.236': 0.12 };

/** The tread, a tenth as deep: the converter then drops the grooves where they are too fine to see, which it cannot do with deep ones. */
function shallow(mesh) {
  const positions = Float32Array.from(mesh.positions), edge = d => positions.reduce(([low, high], value, i) => i % 3 === d ? [Math.min(low, value), Math.max(high, value)] : [low, high], [Infinity, -Infinity]);
  const [y, z] = [edge(1), edge(2)].map(([low, high]) => (low + high) / 2), most = new Map();
  const reach = v => Math.hypot(positions[v + 1] - y, positions[v + 2] - z), strip = v => Math.round(positions[v] * 200);
  for (let v = 0; v < positions.length; v += 3) most.set(strip(v), Math.max(most.get(strip(v)) ?? 0, reach(v)));
  for (let v = 0; v < positions.length; v += 3) {
    const far = reach(v), deep = most.get(strip(v)) - far;
    if (far < 0.285 || deep > 0.012) continue;
    const share = (far + deep * 0.9) / far;
    positions[v + 1] = y + (positions[v + 1] - y) * share;
    positions[v + 2] = z + (positions[v + 2] - z) * share;
  }
  return { ...mesh, positions };
}

export default {
  kinds, wheelKinds, lamps, leftOut,
  /** Material of the tires. */
  tire: 'CAR_TYRE', tireWidth: 0.185,
  /** The painted shell and its published width. The mirrors are of another material. */
  shell: mesh => mesh.material === '00 - BODY', width: 1.735,
  plate: mesh => mesh.material === 'plates', letters: 'MYVI',
  // Simpler cars let the shape of paint and windows go before their shading: bent light shows as dents and dark spots.
  levels: {
    full: {
      wheelError: 0.0006, bend: 0.03,
      kinds: { paint: { error: 0.00003, bend: 0.07 }, glass: { error: 0.0001, bend: 0.06 }, gloss: { error: 0.0003, bend: 0.02 }, chrome: { error: 0.0005, bend: 0.006 }, trim: { error: 0.0006, bend: 0.004 }, tail: { error: 0.0009, bend: 0.002 } },
    },
    medium: { wheelError: 0.0016, bend: 0.008, kinds: { glass: { error: 0.0006, bend: 0.12 }, trim: { error: 0.0018, bend: 0.003 } } },
    low: { wheelError: 0.009, bend: 0.0004, kinds: { glass: { error: 0.0015, bend: 0.2 }, trim: { error: 0.013, bend: 0.0001 }, chrome: { error: 0.012, bend: 0.0002 }, tail: { error: 0.008, bend: 0.0004 } } },
  },
  split: mesh => {
    const name = short(mesh.name), windows = { 'part.011': rearWindows, 'part.012': frontWindows }[name];
    if (mesh.material === 'rimglossy') return [soft(mesh)];
    if (mesh.material === 'CAR_TYRE') return [soft(shallow(mesh))];
    if (name.startsWith('REFRACTREAR') || name === 'part.148') return [{ ...soft(mesh), name }];
    if (windows) {
      const [clear, rest] = cut(mesh, windows);
      return [{ ...clear, name, material: '00 - CLEAR GLASS' }, { ...rest, name, material: name === 'part.011' ? '00 - RED' : '00 - BLACK GLOSSY' }];
    }
    if (name in fine) {
      const far = x => Math.abs(x) >= fine[name];
      return [{ ...soft(only(mesh, far)), name }, { ...only(mesh, x => !far(x)), name }].filter(({ indices }) => indices.length);
    }
    if (closing[name]) return [{ ...only(mesh, closing[name]), name, material: 'bawah' }];
    return [{ ...(name === 'part.022' ? only(mesh, lining) : mesh), name }];
  },
};
