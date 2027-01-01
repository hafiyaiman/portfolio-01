"use client";

import { useEffect, useMemo, useState } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { AdditiveBlending, BufferAttribute, BufferGeometry, FileLoader, Quaternion, ShaderMaterial, Vector3, Vector4, type Camera } from "three";
import { daylight, LAMPS, LIT, litLamps, nightUniforms } from "./nightLights";
import { carBody } from "../physics/carBody";
import { localCar } from "../multiplayer/localCar";
import { isIndoors } from "../environment/parkingFloors";
import { tunnelAt } from "../environment/resortRoads";
import { LampMap } from "./lampMap";
import { addTail, showGlints } from "./wetRoad";
import { addBeacon, BeaconCast } from "./beaconCast";
import { carOf } from "../garage/cars";
import { isPolice } from "../garage/catalog";
import { useGarageStore } from "../garage/useGarageStore";
import { fogDensity } from "../multiplayer/friendLights";
import { streetLamps } from "../hunt/darkLamps";
import { AS_SEEN, pictureUniforms } from "./film";
import type { SkyUniforms } from "./Sky";

useLoader.preload(FileLoader, LAMPS);

const VERTEX = /* glsl */ `
uniform float uNight, uDensity, uKabus, uTall;
attribute float white, lit;
varying float vStrength;
varying float vCore;
varying float vWhite;
void main() {
  vWhite = white;
  vec4 place = viewMatrix * vec4(position, 1.0);
  float d = length(place.xyz), wide = 1.6 + 3.4 * uKabus;
  // Drawn a little nearer, or the lamp itself would cover half of its light.
  gl_Position = projectionMatrix * vec4(place.xyz * (1.0 - 0.6 / max(d, 1.0)), 1.0);
  float size = uTall * projectionMatrix[1][1] * wide / max(d, 1.0);
  gl_PointSize = clamp(size, 3.0, 220.0);
  vCore = 0.3 / wide * max(1.0, 3.0 / max(size, 0.01));
  // Lamps shine farther through fog than what they light.
  float fog = 0.55 * uDensity * d;
  vStrength = lit * uNight * exp(-fog * fog) * mix(1.0, 0.7, uKabus) * smoothstep(3.0, 9.0, d);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uLampColor;
varying float vStrength;
varying float vCore;
varying float vWhite;
${AS_SEEN}
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float halo = (1.0 - r) * (1.0 - r) * (1.0 - r) * 0.42, core = smoothstep(vCore * 1.5, vCore * 0.6, r);
  gl_FragColor = vec4((mix(uLampColor, vec3(0.8, 0.92, 1.0), vWhite) * halo + mix(vec3(1.0, 0.9, 0.72), vec3(1.0), vWhite) * core) * vStrength, 1.0);
  gl_FragColor.rgb = uAsLight > 0.5 ? unfilm(min(gl_FragColor.rgb, 0.97)) * (1.0 + 2.5 * core * vStrength) : linearToOutputTexel(gl_FragColor).rgb;
}
`;

const ahead = new Vector3(), found = new Float32Array(LIT * 4), AHEAD = 30;
/** In a tunnel and in the car park the lamps are there for the car: walls and road have their light painted on. The car is this far ahead of the camera. */
const CAR = 9;
let reach = AHEAD;

/** The lamps that a wet road mirrors and that light up the air are chosen around a place ahead, because those behind the camera are not seen.
 * What the lamps light does not depend on them. */
function shine(camera: Camera, heads: Float32Array, lamps: Vector4[], dt: number, anchor?: { x: number; y: number; z: number }) {
  if (anchor) ahead.set(anchor.x, anchor.y, anchor.z);
  else {
    camera.getWorldDirection(ahead).setY(0).normalize();
    const inside = isIndoors(camera.position.x, camera.position.y, camera.position.z) || tunnelAt(camera.position.x + ahead.x * CAR, camera.position.z + ahead.z * CAR);
    // Glides from one to the other, so that no lamp jumps.
    reach += ((inside ? CAR : AHEAD) - reach) * (1 - Math.exp(-6 * Math.min(dt, 0.1)));
    ahead.multiplyScalar(reach).add(camera.position);
  }
  litLamps(heads, ahead.x, ahead.y, ahead.z, found);
  lamps.forEach((lamp, i) => lamp.fromArray(found, i * 4));
}

const LAMP = { back: -2.1, up: 0.32, side: 0.62, tail: 0.8, braking: 1.8 }, place = new Vector3(), turn = new Quaternion();
/** The player's own rear lights, one on each side, for the wet road behind the car. */
function shineBack() {
  const body = carBody.current, { braking, lightsOff } = localCar.state;
  if (!body) return;
  const strength = braking ? LAMP.braking : lightsOff ? 0 : LAMP.tail;
  place.copy(body.translation());
  turn.copy(body.rotation());
  for (const side of [-LAMP.side, LAMP.side]) addTail(place, turn, LAMP.back + carBody.middle, LAMP.up, strength, side);
}

/** The roof lights of the player's own police car. */
function flashRoof() {
  const body = carBody.current, { build } = useGarageStore.getState();
  if (body && isPolice(build)) addBeacon(place.copy(body.translation()), turn.copy(body.rotation()), carOf(build), localCar.state.siren);
}

function createGlow(uniforms: SkyUniforms) {
  return new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending,
    uniforms: { ...pictureUniforms, uNight: nightUniforms.uNight, uLampColor: nightUniforms.uLampColor, uDensity: uniforms.uDensity, uKabus: uniforms.uKabus, uTall: { value: 800 } },
  });
}

function setTall(material: ShaderMaterial, pixels: number) {
  material.uniforms.uTall.value = pixels / 2;
}

/** The street lamps that burn at night: what they light, and their heads in one draw call. */
export function StreetLamps({ uniforms, anchor }: { uniforms: SkyUniforms; anchor?: { x: number; y: number; z: number } }) {
  const json = useLoader(FileLoader, LAMPS) as string;
  const { heads, geometry, all, lit } = useMemo(() => {
    const { heads, glows, floods } = JSON.parse(json) as Record<"heads" | "glows" | "floods", number[]>, all = new Float32Array([...glows, ...floods]);
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(all, 3));
    geometry.setAttribute("white", new BufferAttribute(new Float32Array(all.length / 3).fill(1, glows.length / 3), 1));
    const lit = new BufferAttribute(new Float32Array(all.length / 3).fill(1), 1);
    geometry.setAttribute("lit", lit);
    return { heads: new Float32Array(heads), geometry, all, lit };
  }, [json]);
  const [material] = useState(() => createGlow(uniforms));
  const map = useMemo(() => new LampMap(heads), [heads]);
  useEffect(() => () => map.dispose(), [map]);
  const [beacons] = useState(() => new BeaconCast());
  const [night, setNight] = useState(false);
  useEffect(() => () => beacons.dispose(), [beacons]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  // A hunt puts some of them out.
  useEffect(() => {
    streetLamps.current = { heads, glows: all, lit, material };
    return () => { streetLamps.current = null; };
  }, [heads, all, lit, material]);

  // After the follow camera (-2) and the air (-0.5).
  useFrame(({ camera, gl, scene }, dt) => {
    if (daylight.night > 0 !== night) setNight(!night);
    if (!anchor && daylight.night > 0) shineBack();
    if (!anchor) flashRoof();
    beacons.show(camera, fogDensity(scene));
    showGlints(camera.position, daylight.night);
    if (daylight.night === 0) return;
    map.follow(heads);
    nightUniforms.uLampMap.value = map.texture;
    nightUniforms.uLampArea.value.fromArray(map.area);
    nightUniforms.uLampRows.value = map.rows;
    shine(camera, heads, nightUniforms.uLamps.value, dt, anchor);
    setTall(material, gl.domElement.height);
  }, -0.4);

  // Before the wisps, so that kabus lies over them.
  return <>
    <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-2} visible={night} />
    <primitive object={beacons.glare} dispose={null} />
  </>;
}
