// What buildCabin.mjs has to know about the interior of the original Axia G. Lengths are the original's, in metres.
/** The game draws the faces of the dials, their needles and the picture on the screen itself. */
const DRAWN = /^(Object02[23]|sm_(fuel|rpm|sp|water|37)|gear_set|Plane_|speedr_set)|_indicator$/;
const LOOKS = {
  leatherdash: 'dash', windows_int: 'glass', '00 - INTERIOR GREY': 'lining', '00 - TYRE': 'panel', '00 - PLASTIC BLACK': 'black', '00 - BLACK GLOSSY': 'black', '00 - PLATE HOLDER': 'panel',
  '00 - CHROME': 'metal', '00 - RIMS': 'metal', '00 - RED': 'red', 'Material #109.001': 'mirror', 'Material #110.001': 'mirror', '00 - MAP BEZZA': 'gloss',
};
/** The dashboard, the floor, the frame of the radio, and the glass of the middle mirror. */
const OWN = { 'Axia.127': 'dash', 'Axia.156': 'carpet', 'Group_013_043_001.001': 'gloss', 'MC2.340': 'mirror', 'Axia.157': 'fabric', 'Axia.158': 'fabric' };

const axia = {
  outside: '../../../../scripts/cars/axia.mjs',
  look({ name, path, material }) {
    // The plain copy for other drivers, and the telephone on the dashboard.
    if (/WHEEL_|SUSP_|_LR\/|ARROW_/.test(path) || DRAWN.test(name) || /^Base(\.|$)/.test(name)) return null;
    if (path.includes('/STEER_HR') && material === '00 - PLASTIC BLACK') return 'leather';
    return OWN[name.replace(/^fazt3ds\.(SAGA\.)?/, '')] ?? LOOKS[material] ?? null;
  },
  steering: ({ path }) => path.includes('/STEER_HR'),
  rim: ({ name }) => name.endsWith('_011_SUB1'),
  /** The speed in the middle, the revs on the left, and fuel and heat on the right. */
  dials: { part: ({ name, path }) => name === 'Object022' && !path.includes('_LR/'), Speed: [0, 0, 0.046], Revs: [0.083, -0.01, 0.036], Fuel: [-0.083, -0.01, 0.034] },
  screen: ({ name, path }) => name === 'Group_013_043_001' && !path.includes('_LR/'),
  /** From the middle of the wheel to the driver's eye. */
  eye: [0, 0.25, -0.4],
};
export default axia;
