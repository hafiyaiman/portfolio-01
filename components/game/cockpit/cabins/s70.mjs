// What buildCabin.mjs has to know about the interior of the original S70. Lengths are the original's, in metres.
const LOOKS = {
  leaterdash: 'dash', alcantara: 'dash', leatersoft: 'pale', steertepi: 'leather', steertengah: 'leather', shiftleather: 'leather', seatdepan: 'fabric', seatdepan2: 'fabric', carpet: 'carpet', bawah: 'carpet', speakers: 'print', lampuatas: 'print', stitch: 'red',
  intplasticnotrough: 'black', acrubber: 'panel', blackbg: 'black', 'inner ao': 'panel', dots: 'black', trim: 'metal', mirror1: 'mirror', 'int glass': 'glass', seatbelt: 'fabric', '00 - MAP BEZZA2': 'gloss',
  '00 - PLASTIC BLACK': 'black', '00 - INT PLASTIC BLACK': 'black', '00 - INT LIGHT PLASTIC': 'pale', '00 - INTERIOR GREY': 'lining', '00 - INTERIOR 2': 'lining', '00 - BLACK GLOSSY': 'gloss', '00 - CHROME': 'metal', '00 INT - METAL': 'metal',
};
/** One of the three layers of the display behind the wheel. The game draws two round dials on it. */
const isDisplay = name => name.endsWith('mesh_30_91.nr.001');

const s70 = {
  outside: '../../../../scripts/cars/s70.mjs',
  look({ name, path, material }) {
    if (/WHEEL_|SUSP_|ARROW_/.test(path)) return null;
    if (isDisplay(name)) return 'lamps';
    return LOOKS[material] ?? null;
  },
  steering: ({ path }) => path.includes('/STEER_HR'),
  rim: ({ material }) => material === 'steertepi',
  dials: { part: ({ name }) => isDisplay(name), Revs: [0.072, 0, 0.046], Speed: [-0.072, 0, 0.046] },
  screen: ({ material }) => material === '00 - MAP BEZZA2',
  lamps: { width: 0.04 },
  /** From the middle of the wheel to the driver's eye. */
  eye: [0, 0.25, -0.4],
};
export default s70;
