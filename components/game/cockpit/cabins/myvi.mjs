// What buildCabin.mjs has to know about the interior of the original Myvi. Lengths are the original's, in metres.
/** Most names begin with the same long words; only the number at the end tells them apart. */
const short = name => name.replace(/^.*_2017\./, 'part.');
/** The game draws the dials, their needles and the picture on the screen itself. */
const DRAWN = new Set(['part.015', 'part.021', 'part.029', 'part.031', 'part.131', 'part.054', 'Plane_011_001', 'GAUGE_CLOCK', 'PWR2']);
/** Second copies of a part, stickers and cards. */
const LEFT = /^(Circle\.00[25]|z45100_12E00_02\.00[23]|CREDITCARD|single-card|part\.009|part\.0(01|39)$|bumpers|door$)/;
const LOOKS = {
  leaterdash: 'dash', carpet: 'carpet', bawah: 'carpet', seatdepan: 'fabric', seatdepan2: 'fabric', steertepi: 'leather', steertengah: 'leather', shiftleather: 'leather', speakers: 'print', aircondbutton: 'black', lampuatas: 'print',
  mirror1: 'mirror', mirror2: 'mirror', int_glass: 'glass', tepiglas: 'black', '00 - MAP BEZZA': 'gloss', '00 - TYRE': 'panel', '00 - PLASTIC BLACK': 'black', '00 - INT PLASTIC BLACK': 'panel', '00 - INT LIGHT PLASTIC': 'pale',
  '00 - INTERIOR GREY': 'lining', '00 - INTERIOR 2': 'lining', '00 - BLACK GLOSSY': 'black', '00 - STEERIING BUTTON': 'gloss', '00 - SIGNAL/WIPER': 'black', '00 - CHROME': 'metal', '00 INT - METAL': 'metal', '00 - RED': 'red',
};
/** The display between the dials, the lower dashboard, the shining middle with the screen, and the glass of the middle mirror. */
const OWN = { Screen: 'gloss', 'part.140': 'panel', hoh: 'panel', 'part.038': 'gloss', mirror_mid: 'mirror' };

const myvi = {
  outside: '../../../../scripts/cars/myvi.mjs',
  /** The original has the most triangles of all. */
  coarser: 1.6,
  look({ name, path, material }) {
    const id = short(name);
    if (/WHEEL_|SUSP_|ARROW_|CLUSTER|_series|cluster\./.test(path) || DRAWN.has(id) || LEFT.test(id) || /^Screen\./.test(id)) return null;
    return OWN[id] ?? LOOKS[material] ?? null;
  },
  steering: ({ path }) => path.includes('/STEER_HR'),
  rim: ({ material }) => material === 'steertepi',
  /** In the two rings below the original's faces. */
  dials: { part: ({ name }) => short(name) === 'part.015', Revs: [0.0915, -0.042, 0.05], Speed: [-0.0915, -0.042, 0.05] },
  screen: ({ name }) => short(name) === 'part.008',
  lamps: { width: 0.044 },
  /** From the middle of the wheel to the driver's eye. */
  eye: [0, 0.32, -0.42],
};
export default myvi;
