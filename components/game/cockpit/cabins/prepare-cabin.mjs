// Usage, from the root of the repo: node --experimental-strip-types components/game/cockpit/cabins/prepare-cabin.mjs <car> /path/to/the/original
import { readKn5 } from '../../../../scripts/cars/kn5.mjs';
import { CARS } from '../../garage/cars.ts';
import { writeModel } from '../../models/kitFiles.mjs';
import { CREDITS } from './credits.mjs';
import { buildCabin } from './buildCabin.mjs';

const [id, source] = process.argv.slice(2);
if (!CARS[id] || !source) throw new Error('Give a car of garage/cars.ts and the path of its original model.');
const { default: facts } = await import(`./${id}.mjs`), { default: outside } = typeof facts.outside === 'string' ? await import(facts.outside) : facts.outside ?? {};
const { cockpit, eye } = buildCabin(await (facts.read ?? readKn5)(source, CARS[id].spec), facts, outside, CARS[id].spec);
cockpit.userData = { ...CREDITS[id], modifications: 'The interior only, as far as the driver sees it, simplified, sorted by material, with new texture coordinates, baked shading and places for dials and a screen.' };
cockpit.traverse(node => { if (/^(Dial|Screen|Lamps|Steering)/.test(node.name)) console.log(node.name, node.position.toArray().map(v => v.toFixed(3)).join(' '), node.userData); });
console.log('eye', eye.toArray().map(v => v.toFixed(3)).join(', '));
await writeModel(cockpit, `cockpit/${id}.glb`);
