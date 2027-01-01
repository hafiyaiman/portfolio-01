// What scripts/build-cars.mjs has to know about the original model of the X50.
/** Our material for each of the original's on the outside. Anything else belongs to the cabin and is left out. The last seven are made by "split". */
const kinds = {
  '00 - BODY': 'paint', '00 - PLASTIC BLACK': 'trim', '00 - BLACK GLOSSY': 'gloss', '00 - TYRE': 'trim', '00 - CHROME': 'chrome', '00 - RIMS': 'chrome',
  '00 - WINDOW': 'glass', '00 - DARK GLASS': 'glass', '00 - CLEAR GLASS': 'lens', '00 - RED GLASS': 'red', mirror: 'chrome',
  'daytime light': 'head', 'rear light': 'tail', 'reverse light': 'reverse', 'rear lamp housing': 'red', 'rear lamp cover': 'lens', 'high brake light': 'brake',
  'grille wires': 'rubber',
};
const wheelKinds = { '00 - RIMS': 'alloy', '00 - BLACK GLOSSY': 'gloss', EXT_brake__D_brake: 'disc', EXT_tyre__Gomma_Base_dds: 'rubber' };
/** The round lenses of the low beam. */
const lamps = { X50_325_: 'head', X50_306_: 'head' };
// The clear cover of the speedometer, which counts as seen because it is clear, and that of the camera in the badge.
const leftOut = ['X50_863_', 'X50_2195_'];

/** The original stands lower than the real car, so the body goes up by this much on its wheels. */
const LIFT = 0.05;
const inside = ({ positions }, low, high) => positions.every((v, i) => (i % 3 ? v : Math.abs(v)) >= low[i % 3] && (i % 3 ? v : Math.abs(v)) <= high[i % 3]);

/** The lamps share the chrome of the grille and the rims, so they are told apart by where they are. */
function role(mesh) {
  const { material, name, indices } = mesh;
  if (material === '00 - RIMS' && inside(mesh, [0.58, 0.3, 1.9], [0.935, 0.5, 2.295])) return 'daytime light';
  if (material === '00 - RIMS' && /^X50_13(66|71|74|79)_/.test(name)) return 'rear light';
  if (material === '00 - CHROME' && inside(mesh, [0.6, 0.555, -2.33], [0.75, 0.605, -2.25])) return 'reverse light';
  // Under the clear part of the cover the housing stays bright.
  if (/CHROME|RIMS/.test(material) && inside(mesh, [0.46, 0.5, -2.37], [0.92, 0.69, -1.88]) && !inside(mesh, [0.74, 0.555, -2.29], [0.9, 0.605, -2.1])) return 'rear lamp housing';
  // A kind of their own, black like the rubber, so that the simplest car can do without them.
  if (name.startsWith('X50_1785_')) return 'grille wires';
  // Single bulbs, too fine to see.
  return material === '00 - CLEAR GLASS' && indices.length < 30 ? 'bulb' : material;
}

function split(mesh) {
  if (mesh.path.includes('/WHEEL_')) return [mesh];
  // The original's plates are a little narrow.
  const wider = mesh.material === 'Material #1456.001' ? 1.12 : 1;
  const moved = { ...mesh, material: role(mesh), positions: mesh.positions.map((v, i) => i % 3 === 0 ? v * wider : i % 3 === 1 ? v + LIFT : v) };
  if (mesh.material !== '00 - RED GLASS') return [moved];
  // One mesh holds the covers of the rear lamps, the high brake light and the reflectors in the bumper.
  const cover = [], high = [], rest = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const corners = mesh.indices.subarray(i, i + 3), y = mesh.positions[corners[0] * 3 + 1];
    (y > 0.9 ? high : y > 0.4 ? cover : rest).push(...corners);
  }
  return [{ ...moved, material: 'rear lamp cover', indices: Uint32Array.from(cover) }, { ...moved, material: 'high brake light', indices: Uint32Array.from(high) }, { ...moved, indices: Uint32Array.from(rest) }];
}

export default {
  kinds, wheelKinds, lamps, leftOut, split,
  /** Material of the tires. */
  tire: 'EXT_tyre__Gomma_Base_dds', tireWidth: 0.215,
  /** The painted shell, and its published width. The mirrors are black. */
  shell: mesh => mesh.material === '00 - BODY', width: 1.8, tall: 0.886,
  plate: mesh => mesh.material === 'Material #1456.001',
  // The bumper and the doors are nearly flat, where the smallest ripple shows; the wide wheel arches are black trim.
  levels: {
    full: { kinds: { paint: { error: 0.00003, bend: 0.15 }, trim: { error: 0.0004, bend: 0.03 } } },
    medium: { kinds: { paint: { error: 0.00015, bend: 0.3 }, trim: { error: 0.002, bend: 0.008 } } },
    low: { kinds: { paint: { error: 0.0018, bend: 0.5 }, trim: { error: 0.008, bend: 0.0008 }, rubber: { error: 1, bend: 0 } } },
  },
};
