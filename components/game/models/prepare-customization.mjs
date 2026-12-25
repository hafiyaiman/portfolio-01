// Exports the workshop parts that the default car does not wear.
// Usage: node --experimental-strip-types components/game/models/prepare-customization.mjs /path/to/source.glb
import { Group } from 'three';
import { CUSTOM_PARTS, DEFAULT_BUILD, selectedParts } from '../garage/catalog.ts';
import { readKit, writeModel } from './kitFiles.mjs';

const { parts } = await readKit(process.argv[2]);
const root = new Group(), fitted = selectedParts(DEFAULT_BUILD);
root.name = 'Customization';
root.userData = { source: 'User-supplied Nissan Silvia S15 by ZapupaNekra', license: 'CC BY 4.0', modifications: 'Selected alternate panels, assembled coordinates, replacement materials' };
for (const part of parts) {
  const { sourcePart } = part.userData;
  if (!CUSTOM_PARTS.has(sourcePart) || fitted.has(sourcePart)) continue;
  delete part.userData.group;
  root.add(part);
}
await writeModel(root, 'silvia-customization.glb');
