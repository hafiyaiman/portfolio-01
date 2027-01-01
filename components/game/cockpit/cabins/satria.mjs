// What buildCabin.mjs has to know about the interior of the original Satria Neo R3, made ready for the track. Lengths are the original's, in metres.
/** The game draws the faces of the dials, their needles and the picture of the radio itself. */
const DRAWN = /^(Circle\.(003|005|031|035)|GAUGE_|gear_set|speedr_set|gaugecluster|Plane_01|rAdin03|Object001)|_indicator/;
/** Stickers, and second copies of a part. */
const LEFT = /^(Cylinder\.016|INT_Badge)/;
const LOOKS = {
  leaterdash: 'dash', alcantara: 'fabric', seatdepan: 'fabric', seatdepan2: 'fabric', bawah: 'carpet', steertepi: 'leather', rollcage: 'pale', blackbg: 'black', 'inner ao': 'panel', dots: 'black', carbon: 'gloss', shifter: 'metal', speakers: 'print', buttons: 'print', seatbeltred: 'red',
  int_nardi_dark_metal: 'gloss', int_nardi_light_metal: 'metal', int_nardi_center_cap: 'gloss', intplasticnotrough: 'black', lampureflektor: 'metal', 'Material #25ffs': 'gloss', mirror1: 'mirror', int_glass: 'glass', 'int glass': 'glass', meter: 'lamps',
  '00 - INTERIOR 2': 'lining', '00 - INTERIOR GREY': 'lining', '00 - PLASTIC BLACK': 'black', '00 - INT PLASTIC BLACK': 'black', '00 - INT LIGHT PLASTIC': 'pale', '00 - BLACK GLOSSY': 'gloss', '00 INT - METAL': 'metal',
};

/** The glass over the two gauges on the dashboard. */
const GAUGES = ({ name }) => name === 'int_glass_2.001';

const satria = {
  /** The car of the game is another Satria, made by scripts/build-satria.mjs. This one is a tenth too large all over. */
  outside: { default: { tire: 'CAR_TYRE', shell: ({ name }) => name === 'Cylinder.010', width: 1.69 } },
  look({ name, path, material }) {
    if (/WHEEL_|SUSP_|ARROW_|RIM_/.test(path) || DRAWN.test(name) || LEFT.test(name)) return null;
    return name === '254.001' ? 'mirror' : name === 'Cylinder.007' ? 'metal' : LOOKS[material] ?? null;
  },
  steering: ({ path }) => path.includes('/STEER_HR'),
  rim: ({ material }) => material === 'steertepi',
  /** The revs on the left, the speed on the right, and fuel and boost in the two gauges on the dashboard. */
  dials: { part: ({ name }) => name === 'Circle.002', Revs: [0.083, 0, 0.05], Speed: [-0.083, 0, 0.05], Fuel: { part: GAUGES, side: x => x < -0.0245 }, Boost: { part: GAUGES, side: x => x > -0.0245 } },
  screen: ({ name }) => /^(rAdin03|rAdin01_SUB0)$/.test(name),
  /** From the middle of the wheel to the driver's eye. */
  eye: [0, 0.27, -0.42],
};
export default satria;
