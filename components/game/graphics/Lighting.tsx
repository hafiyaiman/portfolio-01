"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import {
  Color,
  CubeCamera,
  CubeUVReflectionMapping,
  DataTexture,
  DirectionalLight,
  EquirectangularReflectionMapping,
  FogExp2,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLCubeRenderTarget,
  type Camera,
  type Scene as ThreeScene,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { gloomAir } from "../hunt/gloom";
import { ownMist, packNow } from "../packs/packControl";
import { startFrame } from "../environment/route";
import { carBody } from "../physics/carBody";
import { useGameStore } from "../stores/useGameStore";
import { Scene } from "../weather/scene";
import { sunAt } from "../weather/sun";
import { instantOf, type TimeChoice } from "../weather/times";
import type { Skies } from "../weather/skies";
import { roadInRace, useRaceStore } from "../race/useRaceStore";
import { flashAt } from "../weather/lightning";
import { gentingNow, serverNow, skiesNow, useWeatherStore } from "../weather/useWeatherStore";
import { Splashes } from "../effects/Splashes";
import { Spray } from "../effects/Spray";
import { Wake } from "../effects/Wake";
import { seat } from "../cockpit/useCockpitStore";
import { withoutOwnRoof } from "./beaconCast";
import { carEnvironment } from "./carEnvironment";
import { compileAhead } from "./compileAhead";
import { setAirFog } from "./airFog";
import { underRoof } from "../environment/roofs";
import { isLight, pictureNow } from "./picture";
import {
  addFlash,
  airAt,
  cameraFar,
  createAir,
  createFaceSchedule,
  GROUND_LIGHT,
  pavementHeightAt,
  placeBlob,
  REFLECTION_LAYER,
  REFLECTIONS,
  SHADOWS,
  SKY,
  skyPixels,
  SKY_LIGHT,
  snapToTexel,
  type Air as AirState,
  type SunShadow,
} from "./lightingSettings";
import { Mist } from "./Mist";
import { daylight, daylightStep, nightUniforms } from "./nightLights";
import { StreetLamps } from "./StreetLamps";
import { useRehearsal, type Part } from "./rehearsal";
import { dropReflectionFilter, reflectionFilter } from "./reflectionFilter";
import { Rain } from "./Rain";
import { sunlight, turnSun } from "./sunlight";
import { thickenAir } from "./thickMist";
import { wetAir, wetUniforms } from "./wetRoad";
import { createSkyUniforms, Ridges, Sky, type SkyUniforms } from "./Sky";
import { useGraphicsStore, useQuality } from "./useGraphicsStore";
import { useReducedMotion } from "./useReducedMotion";

// The haze fills what lies beyond; on curved paint the difference does not show.
const REFLECTION_FAR = 300;
// Lights are layer-tested too, so the reflection camera needs them on its layer.
const LIT_LAYERS = 1 | (1 << REFLECTION_LAYER);
// After physics (-3), the follow camera (-2) and its controls (-1).
const PRIORITY = -0.5;

type LightAnchor = { x: number; y: number; z: number };

/** The driving scene uses Physics. A stationary preview supplies its own anchor. While `waiting`, reflections are not drawn, only their shaders are asked for. */
export function Lighting({ anchor, waiting = false, timeOverride }: { anchor?: LightAnchor; waiting?: boolean; timeOverride?: TimeChoice } = {}) {
  const { viewDistance: distance, shadows, reflections, effects } = useQuality();
  const viewDistance = anchor ? Math.min(400, distance) : distance;
  const shadow = SHADOWS[shadows];
  const sun = useRef<DirectionalLight>(null);
  const [uniforms] = useState(createSkyUniforms);
  useEffect(() => () => uniforms.uNoise.value.dispose(), [uniforms]);
  return <>
    <Air sun={sun} uniforms={uniforms} viewDistance={viewDistance} fine={effects !== "low"} light={!anchor && isLight({ effects })} anchor={anchor} timeOverride={timeOverride} />
    <Sun light={sun} shadow={shadow.method === "sun" ? shadow : null} anchor={anchor} />
    {!anchor && shadow.method === "blob" && <BlobShadow />}
    <ViewDistance far={cameraFar(viewDistance)} />
    <Reflections sun={sun} option={reflections} anchor={anchor} waiting={waiting} />
    <Sky uniforms={uniforms} />
    <Rain uniforms={uniforms} effects={effects} />
    {!anchor && effects !== "low" && <><Spray uniforms={uniforms} /><Splashes uniforms={uniforms} effects={effects} /><Wake uniforms={uniforms} /></>}
    <Suspense fallback={null}>
      <Ridges uniforms={uniforms} viewDistance={viewDistance} />
      <Mist uniforms={uniforms} effects={effects} />
      <StreetLamps uniforms={uniforms} anchor={anchor} />
    </Suspense>
  </>;
}

type AirParts = { background: Color | null; fog: FogExp2 | null; fill: HemisphereLight | null; sun: DirectionalLight | null; uniforms: SkyUniforms };

function applyAir({ background, fog, fill, sun, uniforms }: AirParts, air: AirState, viewDistance: number, { mist, haze }: Skies) {
  background?.copy(air.haze);
  if (fog) {
    fog.color.copy(air.haze);
    fog.density = air.density;
  }
  if (fill) fill.intensity = air.fill;
  if (sun) {
    sun.color.copy(air.sunColor);
    sun.intensity = air.sun;
  }
  uniforms.uHaze.value.copy(air.haze);
  uniforms.uAway.value.copy(air.away);
  uniforms.uToward.value.copy(air.toward);
  uniforms.uHorizon.value.copy(air.horizon);
  uniforms.uCloud.value.copy(air.cloud);
  uniforms.uLand.value.copy(air.land);
  uniforms.uDensity.value = air.density;
  uniforms.uClarity.value = air.clarity;
  uniforms.uZenith.value.copy(air.zenith);
  uniforms.uSea.value = air.sea;
  uniforms.uView.value = viewDistance;
  uniforms.uWisps.value = air.wisps;
  uniforms.uKabus.value = Math.max(mist ? mist * mist * (3 - 2 * mist) : 0, 0.75 * haze);
  uniforms.uCover.value = air.cover;
  uniforms.uShine.value = sunlight.shine * (1 - 0.95 * air.cover);
}

function setDaylight({ night, dusk, dawn }: { night: number; dusk: number; dawn: number }, { rain, storm, haze }: Skies, cover: number) {
  Object.assign(daylight, { night, dusk, dawn, cover, gloom: (rain + storm) / 2, haze, storm });
}

/** Lightning is the last thing that is added, so that nothing else has to know of it. */
function flash(uniforms: SkyUniforms, air: AirState, storm: number, still: boolean) {
  const { light, azimuth } = flashAt(serverNow(), storm, still);
  uniforms.uFlash.value = light;
  uniforms.uFlashAt.value.set(Math.sin(azimuth), 0.32, -Math.cos(azimuth)).normalize();
  addFlash(air, light);
}

/** Wets the ground and the cars. The clock of the drops turns back at whole rings. */
function setRain({ rain, wet }: Skies, air: AirState, seconds: number, rings: boolean, still: boolean) {
  wetUniforms.uWet.value = wet < 0.004 ? 0 : wet;
  wetUniforms.uRain.value = rain;
  wetUniforms.uRings.value = rings ? 1 : 0;
  wetUniforms.uRainTime.value = (wetUniforms.uRainTime.value + Math.min(seconds, 0.1)) % 100;
  if (!still) wetUniforms.uDropTime.value = (wetUniforms.uDropTime.value + Math.min(seconds, 0.1)) % 100;
  wetAir(air);
}

const dayGlow = new Color(SKY.sunGlow), duskGlow = new Color("#ff9d5c"), moonGlow = new Color("#3d4a66");

function showNight(uniforms: SkyUniforms, stars: boolean) {
  const { night, dusk } = daylight;
  nightUniforms.uNight.value = uniforms.uNight.value = night;
  uniforms.uGlow.value.copy(dayGlow).lerp(duskGlow, dusk).lerp(moonGlow, night);
  uniforms.uStars.value = stars ? Math.max(0, 2 * night - 1) * (1 - uniforms.uKabus.value) * (1 - uniforms.uCover.value) : 0;
}

/** Seconds in which the sun moves to an hour that was chosen. */
const HOURS_PASS = 7;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** The hour that is shown: after a choice the sun wanders there instead of jumping. */
class Hour {
  private from = NaN;
  private shown = NaN;
  private since = -Infinity;
  private choice: TimeChoice | null = null;

  at(choice: TimeChoice, wanted: number, now: number, still: boolean) {
    if (this.choice !== null && this.choice !== choice && !still) { this.from = this.shown; this.since = now; }
    this.choice = choice;
    const share = Math.min(1, (now - this.since) / (1000 * HOURS_PASS));
    return this.shown = share < 1 ? this.from + (wanted - this.from) * smooth(share) : wanted;
  }

  moves(now: number) { return now - this.since < 1000 * HOURS_PASS + 1500; }
}

/** Some stretches of the road have more mist than others, wherever it is low enough for any. */
const patchy = (x: number, z: number) => 0.55 + 0.45 * Math.sin(x / 210 + 1.6 * Math.sin(z / 330)) * Math.sin(z / 260 + 0.7);
const lowMist = { mist: null as number | null, rain: 0, wet: 0 };

/** Fog, sky and light follow the car's altitude and the weather. */
function Air({ sun, uniforms, viewDistance, fine, light, anchor, timeOverride }: {
  sun: RefObject<DirectionalLight | null>;
  uniforms: SkyUniforms;
  viewDistance: number;
  /** Stars, and rings of drops in puddles. */
  fine: boolean;
  /** Whether the picture is kept as light, with the richer air that goes with it. */
  light: boolean;
  anchor?: LightAnchor;
  timeOverride?: TimeChoice;
}) {
  const air = useRef(createAir());
  const background = useRef<Color>(null);
  const fog = useRef<FogExp2>(null);
  const fill = useRef<HemisphereLight>(null);

  const still = useReducedMotion(), settled = useRef(false);
  const scene = useRef<Scene | null>(null), hour = useRef<Hour | null>(null);
  const time = useWeatherStore(state => timeOverride ?? (state.forced ?? state).time), choice = useWeatherStore(state => (state.forced ?? state).choice), pretend = useWeatherStore(state => state.pretend);
  const invalidate = useThree(state => state.invalidate);
  // Chosen in the pause menu, where nothing is drawn by itself.
  useEffect(() => { invalidate(); }, [time, choice, pretend, invalidate]);

  useFrame((_, seconds) => {
    const place = anchor ?? carBody.current?.translation(), wall = performance.now();
    const y = anchor?.y ?? carBody.current?.translation().y ?? startFrame(useGameStore.getState().runStart).spawn.y;
    if (pretend) scene.current = hour.current = null;
    const race = anchor ? null : roadInRace(useRaceStore.getState());
    // The first answer of the server counts at once too: until then the weather was a guess.
    const known = useWeatherStore.getState().weather !== null;
    (scene.current ??= new Scene()).follow(height => skiesNow(height, race), wall, still || anchor ? `${choice} ${race} ${known}` : `${race} ${known}`, choice);
    // The chosen afternoon keeps the light that it always had.
    const instant = timeOverride ? instantOf(timeOverride, serverNow()) : gentingNow();
    const skies = scene.current.at(y), day = sunAt((hour.current ??= new Hour()).at(time, instant, wall, still || anchor !== undefined)), moves = hour.current.moves(wall);
    turnSun(time === "afternoon" ? null : day, !known || pretend !== null || !settled.current, moves ? 1 - Math.exp(-3 * Math.min(seconds, 0.1)) : 1);
    settled.current = true;
    // A paused picture is only drawn when asked, and the change should be seen there too.
    if (moves || scene.current.hurries(wall)) invalidate();
    airAt(y, viewDistance, air.current, skies, day);
    setDaylight(day, skies, air.current.cover);
    gloomAir(air.current, seconds);
    // The mist of a pack hides the sky as well.
    const thick = ownMist(packNow());
    thickenAir(air.current, thick);
    flash(uniforms, air.current, skies.storm, still);
    applyAir({ background: background.current, fog: fog.current, fill: fill.current, sun: sun.current, uniforms }, air.current, viewDistance, thick > 0 ? { ...skies, mist: Math.max(skies.mist ?? 0, thick) } : skies);
    showNight(uniforms, fine);
    pictureNow.sun = sun.current;
    pictureNow.noise = uniforms.uNoise.value;
    pictureNow.rain = skies.rain;
    pictureNow.still = still;
    const open = place && underRoof(place.x, place.y, place.z) ? 0 : 1;
    pictureNow.open += (open - pictureNow.open) * (1 - Math.exp(-5 * Math.min(seconds, 0.1)));
    Object.assign(lowMist, { mist: (skies.mist ?? 0.12) * (place ? patchy(place.x, place.z) : 1), rain: skies.rain, wet: skies.wet });
    setAirFog(light, air.current, sunlight.glow, lowMist as Skies, day.dawn * day.dusk, y, seconds);
    setRain(skies, air.current, seconds, fine, still);
  }, PRIORITY);

  return <>
    <color ref={background} attach="background" args={[SKY.hazeLow]} />
    <fogExp2 ref={fog} attach="fog" args={[SKY.hazeLow]} />
    <hemisphereLight ref={fill} args={[SKY_LIGHT, GROUND_LIGHT]} layers-mask={LIT_LAYERS} />
  </>;
}

function setCameraFar(camera: Camera, far: number) {
  if (!(camera instanceof PerspectiveCamera)) return;
  camera.far = far;
  camera.updateProjectionMatrix();
}

function ViewDistance({ far }: { far: number }) {
  const camera = useThree(state => state.camera);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    setCameraFar(camera, far);
    invalidate();
  }, [camera, far, invalidate]);
  return null;
}

// Three.js keeps the old map when only mapSize changes.
function releaseShadowMap(light: DirectionalLight) {
  light.shadow.dispose();
  light.shadow.map = null;
  light.shadow.mapPass = null;
}

function Sun({ light: ref, shadow, anchor }: { light: RefObject<DirectionalLight | null>; shadow: SunShadow | null; anchor?: LightAnchor }) {
  const [target] = useState(() => new Object3D());
  const scratch = useRef(new Vector3());
  const invalidate = useThree(state => state.invalidate);
  // Every lit shader depends on whether the sun has a shadow map.
  const rehearse = useCallback<Part>(({ shadows }) => {
    const light = ref.current, cast = light?.castShadow ?? false;
    if (light) light.castShadow = SHADOWS[shadows].method === "sun";
    return () => { if (light) light.castShadow = cast; };
  }, [ref]);
  useRehearsal(rehearse);

  useLayoutEffect(() => {
    const light = ref.current;
    if (!light) return;
    if (shadow) {
      const { radius, mapSize } = shadow, camera = light.shadow.camera;
      light.shadow.mapSize.set(mapSize, mapSize);
      camera.left = camera.bottom = -radius;
      camera.right = camera.top = radius;
      camera.near = 1;
      camera.far = 2 * sunDistance(shadow);
      camera.updateProjectionMatrix();
    }
    invalidate();
    return () => releaseShadowMap(light);
  }, [ref, shadow, invalidate]);

  useFrame(() => {
    const light = ref.current, point = anchor ?? carBody.current?.translation();
    if (!light) return;
    if (shadow && point) {
      const { x, y, z } = point;
      snapToTexel(scratch.current.set(x, y, z), 2 * shadow.radius / shadow.mapSize, target.position, sunlight.direction);
    }
    light.position.copy(target.position).addScaledVector(sunlight.direction, shadow ? sunDistance(shadow) : 100);
  }, PRIORITY);

  return <>
    <primitive object={target} />
    <directionalLight ref={ref} position={sunlight.direction} target={target} layers-mask={LIT_LAYERS}
      castShadow={shadow !== null} shadow-bias={-0.0004} shadow-normalBias={0.05} />
  </>;
}

// Room for trees and slopes that stand between the car and the sun.
function sunDistance(shadow: SunShadow) {
  return shadow.radius + 150;
}

export function blobTexture() {
  const size = 64, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const edge = Math.min(1, Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1));
    const inside = Math.min(1, (1 - edge) * 1.8);
    pixels[(y * size + x) * 4 + 3] = 255 * inside * inside * (3 - 2 * inside);
  }
  const texture = new DataTexture(pixels, size, size);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function BlobShadow() {
  const ref = useRef<Mesh>(null);
  const { rigidBodyStates } = useRapier();
  const [texture] = useState(blobTexture);
  const scratch = useRef({
    ground: { point: new Vector3(), normal: new Vector3() },
    up: new Vector3(), back: new Vector3(), right: new Vector3(), basis: new Matrix4(),
  });
  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(() => {
    const mesh = ref.current, body = carBody.current;
    if (!mesh) return;
    // The drawn car is interpolated between physics steps; the raw body is not.
    const car = body && rigidBodyStates.get(body.handle)?.object;
    mesh.visible = false;
    if (!car) return;
    const { ground, up, back, right, basis } = scratch.current;
    up.set(0, 1, 0).applyQuaternion(car.quaternion);
    const opacity = placeBlob(ground, car.position, up, useGameStore.getState().grounded, pavementHeightAt, carBody.cgHeight);
    right.crossVectors(ground.normal, back.set(0, 0, 1).applyQuaternion(car.quaternion));
    if (opacity === 0 || right.lengthSq() < 0.01) return;
    right.normalize();
    back.crossVectors(ground.normal, right);
    mesh.quaternion.setFromRotationMatrix(basis.makeBasis(right, back, ground.normal));
    mesh.position.copy(ground.point).addScaledVector(ground.normal, 0.05).addScaledVector(back, -carBody.middle);
    (mesh.material as MeshBasicMaterial).opacity = opacity * 0.6;
    mesh.visible = true;
  }, PRIORITY);

  return <mesh ref={ref} visible={false} renderOrder={2}>
    <planeGeometry args={[2.5, 5.2]} />
    <meshBasicMaterial map={texture} transparent depthWrite={false}
      polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
  </mesh>;
}

function publish(texture: Texture | null) {
  if (carEnvironment.texture === texture) return;
  carEnvironment.texture = texture;
  carEnvironment.listeners.forEach(listener => listener());
}

/** A standard material can only use a prefiltered (PMREM) environment, and
 * handing it the raw cube would refilter inside the main render. So the cube is
 * drawn face by face from one frozen position and filtered here into a second
 * target, only once all six faces are done. The car keeps the last complete
 * result meanwhile, so it never shows a half-updated cube. The filter costs two
 * small passes per roughness level, once every 6, 12 or 24 frames. */
class LiveReflection {
  private readonly cube: WebGLCubeRenderTarget;
  private readonly camera: CubeCamera;
  private next: ReturnType<typeof createFaceSchedule>;
  private filtered: WebGLRenderTarget | null = null;

  constructor(size: number) {
    this.cube = new WebGLCubeRenderTarget(size, { type: HalfFloatType });
    this.camera = new CubeCamera(0.1, REFLECTION_FAR, this.cube);
    this.camera.layers.set(REFLECTION_LAYER);
    this.next = createFaceSchedule(1);
  }

  /** Starts a new cube. The last complete one stays meanwhile. */
  pace(everyFrames: number) {
    this.next = createFaceSchedule(everyFrames);
  }

  /** Returns the filtered texture once the first full cube is ready. */
  update(gl: WebGLRenderer, scene: ThreeScene, generator: PMREMGenerator, x: number, y: number, z: number) {
    const { filter, face } = this.next();
    if (filter) this.filtered = generator.fromCubemap(this.cube.texture, this.filtered);
    if (face === 0) this.moveTo(gl, x, y, z);
    if (face !== null) this.drawFace(gl, scene, face);
    return this.filtered?.texture ?? null;
  }

  compile(gl: WebGLRenderer, scene: ThreeScene) {
    const target = gl.getRenderTarget();
    // Shaders for a texture differ from those for the screen.
    gl.setRenderTarget(this.cube);
    compileAhead(gl, scene, this.camera.children[0] as PerspectiveCamera);
    gl.setRenderTarget(target);
  }

  private moveTo(gl: WebGLRenderer, x: number, y: number, z: number) {
    const { camera } = this;
    if (camera.coordinateSystem !== gl.coordinateSystem) {
      camera.coordinateSystem = gl.coordinateSystem;
      camera.updateCoordinateSystem();
    }
    camera.position.set(x, y, z);
    camera.updateMatrixWorld();
  }

  private drawFace(gl: WebGLRenderer, scene: ThreeScene, face: number) {
    const target = gl.getRenderTarget(), shadowMap = gl.shadowMap;
    const { autoUpdate, needsUpdate } = shadowMap;
    // The shadow map from the previous frame is good enough here.
    shadowMap.autoUpdate = shadowMap.needsUpdate = false;
    gl.setRenderTarget(this.cube, face);
    const draw = () => gl.render(scene, this.camera.children[face] as PerspectiveCamera);
    if (seat.taken) withoutOwnRoof(this.camera.position, draw);
    else draw();
    gl.setRenderTarget(target);
    shadowMap.autoUpdate = autoUpdate;
    shadowMap.needsUpdate = needsUpdate;
  }

  dispose() {
    this.cube.dispose();
    this.filtered?.dispose();
  }
}

/** daylightStep() as state. */
export function useDaylightStep() {
  const [step, setStep] = useState(daylightStep);
  useFrame(() => {
    const now = daylightStep();
    if (now !== step) setStep(now);
  });
  return step;
}

function filteredSky(generator: PMREMGenerator) {
  const sky = new DataTexture(skyPixels(4 * SKY_SIZE, 2 * SKY_SIZE, daylight, sunlight.direction), 4 * SKY_SIZE, 2 * SKY_SIZE);
  sky.mapping = EquirectangularReflectionMapping;
  sky.colorSpace = SRGBColorSpace;
  sky.wrapS = RepeatWrapping;
  sky.minFilter = sky.magFilter = LinearFilter;
  sky.needsUpdate = true;
  const target = generator.fromEquirectangular(sky);
  sky.dispose();
  return target;
}

/** The sky of the present step of the day, filtered once for everything that shines without a live reflection. */
const shared = { gl: null as WebGLRenderer | null, generator: null as PMREMGenerator | null, target: null as WebGLRenderTarget | null, step: -1, users: 0 };

/** Every borrower gives it back with returnSky(). */
export function borrowSky(gl: WebGLRenderer, step: number) {
  if (shared.gl !== gl) {
    shared.generator?.dispose();
    shared.target?.dispose();
    Object.assign(shared, { gl, generator: new PMREMGenerator(gl), target: null, users: 0 });
  }
  if (!shared.target || shared.step !== step) {
    shared.target?.dispose();
    shared.target = filteredSky(shared.generator!);
    shared.step = step;
  }
  shared.users++;
  return { target: shared.target, gl };
}
export function returnSky(sky: ReturnType<typeof borrowSky>) {
  if (shared.gl !== sky.gl || --shared.users > 0) return;
  shared.target?.dispose();
  shared.target = null;
}

/** Shaders depend on the height of a filtered picture, not on what is in it. */
function pictureOf(size: number) {
  const picture = new Texture({ width: 3 * size, height: 4 * size });
  picture.mapping = CubeUVReflectionMapping;
  return picture;
}
const heightOf = ({ image }: Texture) => (image as { height: number }).height;
const SKY_SIZE = 64;
const fixedSky = pictureOf(SKY_SIZE);
/** Lets the cars reflect a picture of this size for a moment. */
function pretendReflection(size: number) {
  const { texture } = carEnvironment;
  if (!texture || heightOf(texture) === 4 * size) return () => {};
  publish(size === SKY_SIZE ? fixedSky : pictureOf(size));
  return () => publish(texture);
}

function Reflections({ sun, option, anchor, waiting }: {
  sun: RefObject<DirectionalLight | null>;
  option: keyof typeof REFLECTIONS;
  anchor?: LightAnchor;
  waiting: boolean;
}) {
  const gl = useThree(state => state.gl);
  const invalidate = useThree(state => state.invalidate);
  // A live reflection sees the night by itself.
  const step = useDaylightStep(), settings = REFLECTIONS[option], skyStep = settings ? 0 : step;
  // Another size needs other shaders for the car. So when Auto changes the level during a drive, only the pace follows, and the size at the next load.
  const auto = useGraphicsStore(state => state.shown.auto);
  const [kept, keep] = useState({ auto, size: settings?.size ?? SKY_SIZE });
  // A change by hand, also one to Auto, takes the size of its level.
  const keptSize = auto && kept.auto ? kept.size : settings?.size ?? SKY_SIZE;
  if (kept.auto !== auto || kept.size !== keptSize) keep({ auto, size: keptSize });
  const size = settings && keptSize, everyFrames = settings?.everyFrames ?? 1;
  const rehearse = useCallback<Part>(({ reflections }, byAuto) => {
    const next = REFLECTIONS[reflections];
    // The cars reflect the fixed sky where there is no live reflection.
    if (!next) return pretendReflection(SKY_SIZE);
    const nextSize = byAuto && auto ? keptSize : next.size;
    reflectionFilter(gl, nextSize);
    return pretendReflection(nextSize);
  }, [gl, auto, keptSize]);
  useRehearsal(rehearse);
  const live = useRef<{ reflection: LiveReflection; generator: PMREMGenerator } | null>(null);

  useEffect(() => {
    // Also stands in until the first live cube is complete.
    const sky = borrowSky(gl, daylightStep());
    const generator = size ? reflectionFilter(gl, size) : null;
    publish(sky.target.texture);
    const reflection = size ? new LiveReflection(size) : null;
    live.current = reflection && generator && { reflection, generator };
    invalidate();
    return () => {
      live.current = null;
      publish(null);
      reflection?.dispose();
      returnSky(sky);
      if (size) dropReflectionFilter(gl, size);
    };
  }, [gl, size, skyStep, invalidate]);
  // Also those of a level that was chosen for a moment only.
  useEffect(() => () => dropReflectionFilter(gl), [gl]);
  useEffect(() => live.current?.reflection.pace(everyFrames), [gl, size, skyStep, everyFrames]);

  useFrame(({ scene }) => {
    const point = anchor ?? carBody.current?.translation();
    if (!live.current || !point) return;
    if (waiting) return live.current.reflection.compile(gl, scene);
    // The main render makes the shadow map. Drawing lit materials without it is
    // a WebGL error, at startup and right after the shadow setting changes.
    if (sun.current?.castShadow && !sun.current.shadow.map) {
      invalidate();
      return;
    }
    const { reflection, generator } = live.current;
    const { x, y, z } = point;
    const texture = reflection.update(gl, scene, generator, x, y + 0.4, z);
    if (texture) publish(texture);
    // While paused, keep drawing until the new setting is visible.
    else invalidate();
  }, PRIORITY);

  return null;
}
