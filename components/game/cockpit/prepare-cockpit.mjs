// Builds the S15's interior from the supplied parts kit. cockpitParts.mjs decides what each part is.
// Usage, from the root of the repo: node --experimental-strip-types components/game/cockpit/prepare-cockpit.mjs /path/to/source.glb
import { readSource, writeModel } from '../models/kitFiles.mjs';
import { buildCockpit } from './cockpitParts.mjs';

const { meshes, credit } = await readSource(process.argv[2]);
const cockpit = buildCockpit(meshes);
cockpit.userData = { ...credit, modifications: 'The interior only, Y up, sorted by material, with new texture coordinates, baked shading and places for dials and a screen.' };
cockpit.traverse(node => { if (node.name.startsWith('Dial') || node.name === 'Screen') console.log(node.name, node.position.toArray().map(v => v.toFixed(3)).join(' '), node.userData); });
await writeModel(cockpit, 'cockpit/s15.glb');
