// Assembles the default car from the supplied parts kit. silviaParts.mjs decides what each part is.
// Usage: node --experimental-strip-types components/game/models/prepare-silvia.mjs /path/to/source.glb
import { Group } from 'three';
import { CUSTOM_PARTS, DEFAULT_BUILD, selectedParts } from '../garage/catalog.ts';
import { WHEEL_SCALE } from './carFit.ts';
import { readKit, writeModel } from './kitFiles.mjs';
import { brakeDisc } from './silviaParts.mjs';

const { parts, credit } = await readKit(process.argv[2]);
const car = new Group(), body = new Group(), wheel = new Group(), groups = new Map(), fitted = selectedParts(DEFAULT_BUILD);
car.name = 'SilviaS15';
car.userData = {
  ...credit,
  modifications: 'Assembled coupe parts, Y up, with new materials; split lamps, mirrors and grille; added brake discs; kept named editable parts and a wheel prototype.',
};
body.name = 'Body';
wheel.name = 'Wheel';
car.add(body, wheel);
for (const part of parts) {
  const { sourcePart, group } = part.userData;
  if (CUSTOM_PARTS.has(sourcePart) && !fitted.has(sourcePart)) continue;
  delete part.userData.group;
  if (group === 'Wheel') { wheel.add(part); continue; }
  if (!groups.has(group)) {
    const assembly = new Group();
    assembly.name = group;
    groups.set(group, assembly);
    body.add(assembly);
  }
  groups.get(group).add(part);
}
const disc = brakeDisc(WHEEL_SCALE);
delete disc.userData.group;
wheel.add(disc);
await writeModel(car, 'silvia-s15.glb');
