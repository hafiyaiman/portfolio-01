import {
  BackSide, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Shape, type BufferGeometry, type Object3D, type Texture, Matrix4, Vector3, Vector4,
} from "three";
import { finishCar } from "../graphics/carFinish";
import { inCabin, lightByLamps } from "../graphics/nightLights";
import { PLAIN } from "../graphics/plainShading";
import { wetCar } from "../graphics/wetCar";
import type { StationId } from "../radio/stations";
import type { Signal } from "../radio/tuner";
import { DIALS, gearName, glow, lampsOf, needleTurn, wheelTurn, type Glow } from "./dials";
import { dialFace, drawLamps, drawRadio, drawWindow, Face, fuelFace, lampFace, windowFace } from "./faces";
import type { CockpitFiles, Surface } from "./loadCockpit";
import { blades, findPane, WIPED_GLASS, wiperGeometry, withoutWipers } from "./windscreen";
import { airFlow, newWipers, stepWipers, wiperAt } from "./wipers";

/** Metres that one picture of a surface covers. */
const TILE: Record<Surface, number> = { grain: 0.085, weave: 0.055, carpet: 0.13 };
type Look = { color: string; roughness: number; metalness?: number; surface?: Surface; relief?: number; reflects?: number; bounced?: number };
/** By the names that cockpitParts.mjs gives. */
const LOOKS: Record<string, Look> = {
  "Cockpit soft plastic": { color: "#2b2c2f", roughness: 0.78, surface: "grain", relief: 0.7 },
  "Cockpit hard plastic": { color: "#3d3e42", roughness: 0.62, surface: "grain", relief: 0.45 },
  "Cockpit pale plastic": { color: "#9b9da0", roughness: 0.55, surface: "grain", relief: 0.4 },
  "Cockpit black plastic": { color: "#26272a", roughness: 0.5, surface: "grain", relief: 0.25 },
  "Cockpit leather": { color: "#232326", roughness: 0.52, surface: "grain", relief: 0.9 },
  "Cockpit fabric": { color: "#3a4054", roughness: 0.95, surface: "weave", relief: 0.9 },
  "Cockpit red fabric": { color: "#8a1119", roughness: 0.95, surface: "weave", relief: 0.9 },
  "Cockpit carpet": { color: "#36373b", roughness: 1, surface: "carpet", relief: 1 },
  "Cockpit headlining": { color: "#85827b", roughness: 0.97, surface: "weave", relief: 0.5, bounced: 0.6 },
  "Cockpit metal": { color: "#a5a8ac", roughness: 0.3, metalness: 1, reflects: 0.9 },
  "Cockpit mirror": { color: "#cfd6da", roughness: 0.03, metalness: 1, reflects: 1 },
  "Cockpit dial base": { color: "#0c0d0f", roughness: 0.6, surface: "grain", relief: 0.2 },
  "Cockpit gloss black": { color: "#0d0e10", roughness: 0.16, surface: "grain", relief: 0.05 },
  "Cockpit red trim": { color: "#8f1218", roughness: 0.42, surface: "grain", relief: 0.3 },
  "Cockpit button print": { color: "#55585e", roughness: 0.45, surface: "grain", relief: 0.2 },
};
/** How much of the sky's picture a dull surface in the cabin still shows: the roof hides most of it. */
const REFLECTS = 0.8;
/** Light that comes off the seats and the road outside, as a share of a surface's colour. Nothing else reaches what faces down. */
const BOUNCED = 0.1;

/** Glass this clear would take the rain on it along. With `wiped`, the uniforms of WIPED_GLASS, wipers clear it. */
function showDrops(pane: MeshStandardMaterial, wiped: Record<string, { value: unknown }> | null) {
  const { onBeforeCompile } = pane, key = pane.customProgramCacheKey(), marker = "#include <opaque_fragment>";
  pane.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(pane, shader, renderer);
    if (!shader.fragmentShader.includes(marker)) throw new Error("Shader marker opaque_fragment is missing");
    if (wiped) {
      Object.assign(shader.uniforms, wiped);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n#define WIPED\n${WIPED_GLASS}`);
    }
    // carDrop is wetCar's: its w is how much of the pixel a drop covers.
    shader.fragmentShader = shader.fragmentShader.replace(marker, `#ifndef ${PLAIN}\ndiffuseColor.a = max(diffuseColor.a, 0.42 * carDrop.w);\n#endif\n${marker}`);
  };
  pane.customProgramCacheKey = () => `${key}-cockpit${wiped ? "-wiped" : ""}`;
  return pane;
}

export type Dashboard = { rpm: number; speed: number; boost: number; gear: number; steer: number; handbrake: boolean; highBeam: boolean; lightsOff: boolean; dark: number; rain: number };

/** The interior with its materials, dials and screen. One for each time that it is mounted; the files are shared. */
export function dressCockpit({ scene, surfaces }: CockpitFiles, { redline, revs, speed, eye }: { redline: number; revs: number; speed: number; eye: readonly [number, number, number] }) {
  const ranges = { speed: { from: 0, to: speed }, revs: { from: 0, to: revs, red: redline } };
  const root = scene.clone(true), materials: MeshStandardMaterial[] = [], geometries: BufferGeometry[] = [], textures: Texture[] = [], lit: (Glow & { material: MeshStandardMaterial })[] = [];
  const named = new Map<string, MeshStandardMaterial>();
  const keep = (material: MeshStandardMaterial) => { lightByLamps(inCabin(material)); materials.push(material); return material; };
  const dressed = (name: string, shaded = true) => {
    const key = `${name} ${shaded}`, known = named.get(key);
    if (known) return known;
    const { color, roughness, metalness = 0, surface, relief = 1, reflects = REFLECTS, bounced = BOUNCED } = LOOKS[name];
    const material = new MeshStandardMaterial({ name, color, roughness, metalness, side: 2, vertexColors: shaded, envMapIntensity: reflects });
    if (surface) {
      const { color: map, relief: normalMap } = surfaces[surface];
      for (const texture of [map, normalMap]) texture.repeat.setScalar(1 / TILE[surface]);
      Object.assign(material, { map, normalMap });
      material.normalScale.setScalar(relief);
      Object.assign(material, { emissiveMap: map });
      material.emissive.set(color);
      lit.push({ material, day: bounced, night: bounced * 0.05 });
    }
    named.set(key, keep(material));
    return material;
  };
  const panes: Mesh[] = [];
  root.traverse(node => { if (node instanceof Mesh && (node.material as MeshStandardMaterial).name === "Cockpit glass") panes.push(node); });
  const pane = findPane(panes, root, new Vector3(...eye)), wipers = newWipers(), pair = pane ? blades(pane) : [], water = { uWiper: { value: new Vector4() }, uFalls: { value: 0 }, uFlow: { value: 1 } };
  const wiped = (node: Mesh) => pane && {
    ...water, uToPane: { value: new Matrix4().copy(root.matrixWorld).invert().multiply(node.matrixWorld).premultiply(pane.toPane) }, uPaneWay: { value: pane.normal },
    uBlades: { value: pair.map(({ x, y, inner, outer }) => new Vector4(x, y, inner, outer)) }, uSweep: { value: pair[0].sweep },
  };
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const { name } = node.material as MeshStandardMaterial;
    if (name === "Cockpit glass") {
      // Seen from behind, so that the rain lies on its outer side.
      const clear = new MeshStandardMaterial({ name, color: "#b9c8c8", transparent: true, opacity: 0.03, depthWrite: false, side: BackSide, envMapIntensity: 0.25 });
      node.material = showDrops(wetCar(finishCar(clear)), wiped(node));
      materials.push(clear);
      return;
    }
    node.material = dressed(name);
    node.receiveShadow = true;
    const bare = pane && withoutWipers(node, root, pane);
    if (bare) geometries.push(node.geometry = bare);
  });
  const arms = pane ? pair.map(blade => {
    const arm = wiperGeometry(pane, blade), mesh = new Mesh(arm.geometry, dressed("Cockpit black plastic", false));
    geometries.push(arm.geometry);
    arm.turn(0);
    root.add(mesh);
    return arm;
  }) : [];
  let shownWipers = 0;

  const place = (name: string) => {
    const node = root.getObjectByName(name);
    if (!node) throw new Error(`The cockpit has no ${name}`);
    return node;
  };
  const add = (to: Object3D, geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    geometries.push(geometry);
    to.add(mesh);
    return mesh;
  };
  /** A drawn face. It shines by itself: a little by day, more at night while the lamps are on. */
  const show = (to: Object3D, face: Face, geometry: BufferGeometry, { x = 0, y = 0, z = 0, day = 0.35, night = 0.9, unlit = 0.1, clear = false }) => {
    const material = keep(new MeshStandardMaterial({ name: "Cockpit face", map: face.texture, emissiveMap: face.texture, emissive: "#ffffff", roughness: 0.55, envMapIntensity: 0.15, transparent: clear }));
    textures.push(face.texture);
    lit.push({ material, day, night, unlit });
    return add(to, geometry, material, x, y, z);
  };
  const needleMaterial = keep(new MeshStandardMaterial({ name: "Cockpit needle", color: "#ff5a1f", emissive: "#ff3c0a", roughness: 0.4, envMapIntensity: 0.3 }));
  lit.push({ material: needleMaterial, day: 0.45, night: 1.1, unlit: 0.2 });
  /** Thin, pointed and with a tail, on a cap in the middle. */
  const needle = (to: Object3D, radius: number, long = 0.84) => {
    const shape = new Shape([[-0.032, -0.2], [0.032, -0.2], [0.026, 0.1], [0.007, long], [-0.007, long], [-0.026, 0.1]].map(([x, y]) => ({ x: x * radius, y: y * radius })) as never);
    const turning = new Group();
    turning.position.z = 0.0035;
    to.add(turning);
    add(turning, new ExtrudeGeometry(shape, { depth: 0.0006, bevelEnabled: true, bevelThickness: 0.0003, bevelSize: 0.0002, bevelSegments: 1 }), needleMaterial);
    add(turning, new CylinderGeometry(radius * 0.11, radius * 0.13, 0.004, 24).rotateX(Math.PI / 2), dressed("Cockpit black plastic", false));
    return turning;
  };

  // Not every car has the last two. Without a dial for the fuel, the lamps have a place of their own.
  const speedDial = place("DialSpeed"), revDial = place("DialRevs"), fuelDial = root.getObjectByName("DialFuel"), boostDial = root.getObjectByName("DialBoost");
  const disc = (to: Object3D, face: Face) => show(to, face, new CircleGeometry(to.userData.radius, 48), {});
  const thousands = (value: number) => String(Math.round(value / 1000));
  disc(speedDial, dialFace({ dial: ranges.speed, step: 20, fine: 10, label: String, title: "km/h", letters: 0.135 }));
  disc(revDial, dialFace({ dial: ranges.revs, step: 1000, fine: 250, label: thousands, title: "x1000 rpm", letters: 0.2 }));
  if (boostDial) disc(boostDial, dialFace({ dial: DIALS.boost, step: 1, fine: 0.25, label: String, title: "BOOST", unit: "bar", letters: 0.26 }));
  if (fuelDial) disc(fuelDial, fuelFace());
  const window = (to: Object3D, face: Face, wide: number, high: number) => {
    const { radius } = to.userData;
    show(to, face, new PlaneGeometry(wide * radius, high * radius), { y: -0.5 * radius, z: 0.0008, day: 0.8, night: 1 });
  };
  const speedWindow = windowFace(290), gearWindow = windowFace(128), lampWindow = lampFace(), screenFace = new Face(512, 300);
  window(speedDial, speedWindow, 0.86, 0.38);
  window(revDial, gearWindow, 0.44, 0.44);
  const lampPlace = fuelDial ?? place("Lamps"), lampWidth = fuelDial ? 0.72 * fuelDial.userData.radius : lampPlace.userData.width;
  show(lampPlace, lampWindow, new PlaneGeometry(lampWidth, lampWidth / 2), { y: fuelDial ? -0.52 * fuelDial.userData.radius : 0, z: 0.0008, day: 1.2, night: 1, unlit: 1, clear: true });
  const speedNeedle = needle(speedDial, speedDial.userData.radius), revNeedle = needle(revDial, revDial.userData.radius), boostNeedle = boostDial && needle(boostDial, boostDial.userData.radius);
  // The game has neither fuel nor heat: three quarters full, and warm.
  if (fuelDial) for (const turn of [1.177, -Math.PI / 2]) needle(fuelDial, fuelDial.userData.radius, 0.74).rotation.z = turn;
  const screen = place("Screen"), { width } = screen.userData;
  show(screen, screenFace, new PlaneGeometry(width, width * 300 / 512), { day: 0.9, night: 0.8, unlit: 0.8 });

  let glass: Mesh | null = null;
  root.traverse(node => { if (node instanceof Mesh && (node.material as MeshStandardMaterial).name === "Cockpit mirror") glass = node; });

  const steering = place("SteeringWheel"), straight = steering.quaternion.clone();
  let shownSpeed = -1, shownGear = NaN, shownLamps = -1, rpm = 0, boost = 0;
  root.visible = false;
  return {
    root,
    /** The glass of all mirrors. */
    glass: glass as Mesh | null,
    show(visible: boolean) { root.visible = visible; },
    reflect(sky: Texture | null) {
      for (const material of materials) if (material.envMap !== sky) {
        material.envMap = sky;
        material.needsUpdate = true;
      }
    },
    radio: (station: StationId | null, signal: Signal) => drawRadio(screenFace, station, signal),
    update(now: Dashboard, dt: number) {
      // A needle has weight.
      const follow = 1 - Math.exp(-18 * Math.min(dt, 0.1));
      rpm += (now.rpm - rpm) * follow;
      boost += (now.boost - boost) * follow;
      revNeedle.rotation.z = needleTurn(ranges.revs, rpm);
      if (boostNeedle) boostNeedle.rotation.z = needleTurn(DIALS.boost, boost);
      speedNeedle.rotation.z = needleTurn(ranges.speed, now.speed);
      stepWipers(wipers, now.rain, dt);
      water.uWiper.value.set(wipers.time, wipers.stroke, wipers.before, wipers.beforeStroke);
      water.uFalls.value = 1.2 * now.rain;
      water.uFlow.value = airFlow(now.speed);
      const way = wiperAt(wipers);
      if (way !== shownWipers) for (const arm of arms) arm.turn(shownWipers = way);
      steering.quaternion.copy(straight);
      steering.rotateY(wheelTurn(now.steer));
      const kmh = Math.round(Math.max(0, now.speed)), lamps = lampsOf(now);
      if (kmh !== shownSpeed) drawWindow(speedWindow, String(shownSpeed = kmh), "km/h");
      if (now.gear !== shownGear) drawWindow(gearWindow, gearName(shownGear = now.gear));
      if (lamps !== shownLamps) drawLamps(lampWindow, shownLamps = lamps);
      for (const each of lit) each.material.emissiveIntensity = glow(each, now.dark, now.lightsOff);
    },
    dispose() {
      for (const thing of [...materials, ...geometries, ...textures]) thing.dispose();
    },
  };
}
export type DressedCockpit = ReturnType<typeof dressCockpit>;
