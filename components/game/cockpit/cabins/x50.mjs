// What buildCabin.mjs has to know about the interior of the original X50. Lengths are the original's, in metres.
const number = name => Number(name.match(/^X50_(\d+)/)?.[1]);
/** The glass of the mirror in the middle is made of strips. */
const isMirror = id => id >= 825 && id <= 861;
const LOOKS = {
  '00 - TYRE': 'panel', '00 - RIMS': 'pale', '00 - OREN': 'dash', '00 - PLASTIC BLACK': 'black', '00 - BLACK GLOSSY': 'black', '00 - CHROME': 'metal', '00 - CHROME.001': 'metal', int_misc: 'gloss', mirror: 'mirror', '00 - MAP BEZZA': 'gloss', '00 - WINDOW': 'glass',
};
/** Pillars and roof, the dashboard's covers, the frame of the screen and the hood over the dials. */
const OWN = { 1282: 'lining', 1258: 'dash', 1311: 'dash', 1254: 'gloss', 1468: 'black', 1462: 'black' };

const x50 = {
  outside: '../../../../scripts/cars/x50.mjs',
  /** As in scripts/cars/x50.mjs: the body goes up by this much on its wheels. */
  lift: 0.05,
  look({ name, path, material }) {
    const id = number(name);
    if (/WHEEL_|SUSP_|ARROW_/.test(path)) return null;
    if (isMirror(id)) return 'mirror';
    // The black behind the picture of the dials.
    if (name === 'X50') return 'lamps';
    if (path.includes('/STEER_HR')) return { '00 - TYRE': 'leather', '00 - RIMS': 'metal' }[material] ?? LOOKS[material] ?? null;
    return OWN[id] ?? LOOKS[material] ?? null;
  },
  steering: ({ path }) => path.includes('/STEER_HR'),
  rim: ({ name }) => name.startsWith('STEER_HR'),
  /** The car has one wide display: two round dials are drawn on it. */
  dials: { part: ({ name }) => name === 'Plane_001', Revs: [0.062, 0, 0.041], Speed: [-0.062, 0, 0.041] },
  screen: ({ name }) => name.startsWith('avh_280t_glass'),
  lamps: { width: 0.034 },
  /** From the middle of the wheel to the driver's eye. */
  eye: [0, 0.27, -0.4],
};
export default x50;
