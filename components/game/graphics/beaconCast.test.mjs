import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, MeshStandardMaterial, PerspectiveCamera, Quaternion, ShaderLib, UniformsUtils, Vector3 } from 'three';
import { CARS } from '../garage/cars.ts';
import { COCKPITS } from '../cockpit/cockpits.ts';
import { addBeacon, BeaconCast, withoutOwnRoof } from './beaconCast.ts';
import { inCabin, lightByLamps, nightUniforms } from './nightLights.ts';

const { civic } = CARS, glareFrom = at => {
  const cast = new BeaconCast(), camera = new PerspectiveCamera(), color = new Color();
  camera.position.copy(at);
  camera.updateMatrixWorld();
  // `still` keeps the lamps on.
  addBeacon(new Vector3(0, civic.spec.cgHeight, 0), new Quaternion(), civic, 2, 0, true);
  cast.show(camera, 0);
  assert.equal(cast.glare.count, 1);
  cast.glare.getColorAt(0, color);
  return { glare: color.b, lit: nightUniforms.uBeacons.value[0].w };
};

test('the glare of the own roof lights does not lie over the view from the seat, but the road is still lit', () => {
  const { glare, lit } = glareFrom(new Vector3(...COCKPITS.civic.eye));
  assert.equal(glare, 0);
  assert.ok(lit > 0);
});

test('from behind the car and from afar the glare shows', () => {
  for (const back of [5, 40]) assert.ok(glareFrom(new Vector3(0, 2, -back)).glare > 0.1, `${back} m`);
});

test('a roof keeps its own lamps out of the cabin, and only there', () => {
  const source = material => { const shader = { uniforms: UniformsUtils.clone(ShaderLib.standard.uniforms), vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader }; lightByLamps(material); material.onBeforeCompile(shader); return shader.fragmentShader; };
  const cabin = inCabin(new MeshStandardMaterial()), paint = new MeshStandardMaterial();
  assert.ok('IN_CABIN' in cabin.defines && 'STANDARD' in cabin.defines && !('IN_CABIN' in paint.defines));
  assert.match(source(cabin), /#ifdef IN_CABIN[^#]*distance\(uBeacons\[i\]\.xyz/);
});

test('the reflection for the cabin leaves out the own roof lights, but not those of another car', () => {
  const lit = nightUniforms.uBeacons.value;
  lit[0].set(0, 1.5, 0, 1);
  lit[1].set(6, 1.5, 0, 0.7);
  let during;
  withoutOwnRoof(new Vector3(0, 0.9, 0), () => { during = lit.map(({ w }) => w); });
  assert.deepEqual(during, [0, 0.7]);
  assert.deepEqual(lit.map(({ w }) => w), [1, 0.7]);
  assert.throws(() => withoutOwnRoof(new Vector3(), () => { throw new Error('lost'); }), /lost/);
  assert.equal(lit[0].w, 1);
});
