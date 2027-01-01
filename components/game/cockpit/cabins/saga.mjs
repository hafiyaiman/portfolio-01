// What buildCabin.mjs has to know about the interior of the original Saga. Lengths are the original's, in metres.
const number = name => name.match(/(?:MC2|R3)\.(\d+)$/)?.[0];
/** The game draws the faces of the dials, their needles and the picture on the screen itself. */
const DRAWN = new Set(['MC2.003', 'MC2.004', 'MC2.016', 'MC2.033', 'MC2.046', 'MC2.048', 'MC2.052', 'MC2.204', 'MC2.216', 'MC2.383']);
const DRAWN_PATH = /ARROW_|Plane_01|gear_set|speedr_set|_indicator|GAUGE_CLOCK|avh_280t_glass/;
/** Of the outside, what one sees from the seat: seals, wipers, the black edge of the windscreen and the housings of the mirrors. */
const OUTSIDE = new Set(['MC2.025', 'MC2.042', 'MC2.043', 'MC2.045', 'MC2.047', 'MC2.049', 'MC2.060', 'MC2.061', 'MC2.062', 'MC2.065', 'MC2.066', 'MC2.073']);
const LOOKS = {
  seatrear: 'fabric', leaterdash: 'dash', leather3dash: 'leather', sunshade: 'lining', int_misc: 'metal', buttonsFROMCIVIC: 'print',
  '00 - INTERIOR GREY': 'lining', '00 - TYRE': 'panel', '00 - PLASTIC BLACK': 'black', '00 - BLACK GLOSSY': 'gloss', '00 - WHITE GLOSSY': 'print', '00 - CHROME': 'metal', '00 - RED': 'red', '00 - RIMS': 'red',
};

const saga = {
  outside: '../../../../scripts/cars/saga.mjs',
  look({ name, path, material }) {
    const id = number(name);
    if (material === 'mirror1' || material === 'mirror2' || id === 'MC2.340') return 'mirror';
    if (material === 'Int_glass') return 'glass';
    if (OUTSIDE.has(id)) return 'black';
    if (!path.includes('/COCKPIT_HR') || DRAWN.has(id) || DRAWN_PATH.test(path)) return null;
    if (path.includes('/STEER_HR') && material === '00 - RIMS') return 'metal';
    return LOOKS[material] ?? null;
  },
  steering: ({ path }) => path.includes('/STEER_HR'),
  rim: ({ material }) => material === 'leather3dash',
  /** The red rings round the dials. */
  dials: { part: ({ name }) => number(name) === 'MC2.018', Revs: x => x > -0.331, Speed: x => x < -0.331 },
  screen: ({ path }) => /avh_280t_glass/.test(path),
  /** Between the dials. */
  lamps: { at: [-0.331, 1.056, 0.588], width: 0.046 },
  /** From the middle of the wheel to the driver's eye. */
  eye: [0, 0.25, -0.4],
};
export default saga;
