// What scripts/build-cars.mjs has to know about the original model of the S70.
/** Our material for each of the original's on the outside. Anything else belongs to the cabin and is left out. */
const kinds = {
  '00 - BODY': 'paint', '00 - PLASTIC BLACK': 'trim', '00 - BLACK GLOSSY': 'gloss', '00 - CHROME': 'chrome', '00 - CHROMElight': 'chrome',
  '00 - CHROMElightred': 'red', reflektor: 'red', DARKGLASS: 'glass', ext_glass: 'glass', WINDOWS_TINT: 'glass', '00 - CLEAR GLASS': 'lens',
  blackbg: 'trim', bawah: 'trim', 'inner ao': 'trim', lightplastichousing: 'trim', lampureflektor: 'chrome', intercooler: 'trim', ekzos: 'chrome',
  mirror1: 'chrome', brakepad: 'red', CAR_BrakeDisk: 'disc', rimchrome: 'alloy', rimglossy: 'gloss', CAR_TYRE: 'rubber',
};
const lamps = { 'mesh_7_4.': 'head', 'mesh_11_18.': 'head', 'mesh_18_43.nr_mesh_18_43.nr.002': 'head', 'mesh_18_43.nr_mesh_18_43.nr.003': 'head', 'mesh_9_16.': 'tail', 'mesh_7_7.': 'tail', 'mesh_7_6.': 'reverse' };
// Lettering inside the lamps, too fine to see, and the light behind the rear window.
const leftOut = ['.proton.s70.001', '.proton.s70.005', 'mesh_9_14.'];

export default {
  kinds, wheelKinds: kinds, lamps, leftOut,
  /** Material of the tires. */
  tire: 'CAR_TYRE', tireWidth: 0.215,
  /** The painted shell without the mirrors, and its published width. */
  shell: mesh => mesh.material === '00 - BODY' && !mesh.path.includes('DOOR_'), width: 1.809,
  plate: mesh => mesh.name === 'DEALERPLATE', letters: 'S70 R3',
  /** Some names have a word in front that says nothing about the part. */
  split: mesh => [{ ...mesh, name: mesh.name.replace(/^\w+(?=\.proton\.)/, '') }],
};
