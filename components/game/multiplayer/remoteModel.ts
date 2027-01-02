import {
  BufferAttribute, Color, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Quaternion, Vector3, type BufferGeometry, type Material, type Object3D, type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { selectedParts, type Build } from "../garage/catalog.ts";
import type { Car } from "../garage/cars.ts";
import { finishCar } from "../graphics/carFinish.ts";
import { wetCar } from "../graphics/wetCar.ts";
import { BEACON_LIGHT, beaconLight, type BeaconRole, type Siren } from "../models/beacons.ts";
import { HEAD_LIGHT, LAMP_LIGHT } from "../models/carFit.ts";
import { dress } from "../models/livery.ts";
import { mergeCar } from "../models/mergeCar.ts";
import { numberPlates } from "../models/numberPlate.ts";
import { mountsOf, staticLengthOf } from "../physics/vehicle.ts";
import type { Lights } from "./protocol.ts";

const GHOST_OPACITY = 0.35;
const AT_REST: Record<string, number> = { head: LAMP_LIGHT.head, signal: LAMP_LIGHT.signal, tail: LAMP_LIGHT.tail, brake: 0, reverse: 0, beaconLeft: BEACON_LIGHT.off, beaconRight: BEACON_LIGHT.off };

/** What all remote cars of one kind share. At most four meshes per car instead of eighteen, because
 * draw calls are what the game has least of. Only parts with a picture on them, as some medium models have, need one more each. */
export type RemoteParts = {
  car: Car;
  scene: Object3D;
  paint: MeshStandardMaterial;
  /** The one of the model, which "paint" is a copy of. */
  modelPaint: Material;
  trim: MeshStandardMaterial; trimGhost: MeshStandardMaterial;
  glass: MeshStandardMaterial; glassGhost: MeshStandardMaterial;
  lamps: MeshBasicMaterial; lampsGhost: MeshBasicMaterial;
  wheels: { geometry: BufferGeometry; material: MeshStandardMaterial; ghost: MeshStandardMaterial }[];
  /** For the model's materials with a picture, other than its paint. */
  pictured: Map<Material, Look>;
  /** Paint of the cars that exist, which each have their own colour. */
  painted: Set<MeshStandardMaterial>;
  /** For the cars that exist and those built from now on. */
  setEnvironment(texture: Texture): void;
  dispose(): void;
};

type Look = { solid: Material; ghost: Material };

const isLamp = (material: MeshStandardMaterial, role?: string) => !!role || material.emissive.getHex() !== 0;

function ghostOf<T extends Material>(material: T): T {
  const ghost = material.clone() as T;
  ghost.transparent = true;
  ghost.opacity = material.opacity * GHOST_OPACITY;
  ghost.forceSinglePass = true;
  return ghost;
}

export function createRemoteParts(scene: Object3D, car: Car): RemoteParts {
  let paint: MeshStandardMaterial | undefined, modelPaint: Material | undefined;
  scene.traverse(node => {
    if (node instanceof Mesh && node.material.name === car.paint) paint = (modelPaint = node.material as MeshStandardMaterial).clone();
  });
  const wheel = scene.getObjectByName("Wheel");
  if (!paint || !modelPaint || !wheel) throw new Error("The car model has no paint or wheel.");
  // Three.js would otherwise draw double-sided glass twice.
  paint.forceSinglePass = true;
  const trim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.45, side: DoubleSide });
  const glass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.25, side: DoubleSide, transparent: true, forceSinglePass: true });
  const lamps = new MeshBasicMaterial({ vertexColors: true });
  const wheels = mergeCar(wheel, new Set()).group.children.map(mesh => {
    const { geometry, material: source } = mesh as Mesh<BufferGeometry, MeshStandardMaterial>;
    geometry.scale(...car.wheelScale);
    const material = source.clone();
    material.forceSinglePass = true;
    return { geometry, material, ghost: ghostOf(material) };
  });
  const parts = { trim, trimGhost: ghostOf(trim), glass, glassGhost: ghostOf(glass), lamps, lampsGhost: ghostOf(lamps) };
  const pictured = new Map<Material, Look>(), picturedLit: MeshStandardMaterial[] = [], picturedLamps: Material[] = [];
  scene.getObjectByName("Body")?.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const source = node.material as MeshStandardMaterial;
    if (!source.map || source.name === car.paint || pictured.has(source)) return;
    if (isLamp(source, node.userData.role)) {
      const solid = new MeshBasicMaterial({ map: source.map, vertexColors: true }), look = { solid, ghost: ghostOf(solid) };
      pictured.set(source, look);
      picturedLamps.push(look.solid, look.ghost);
    } else {
      const solid = finishCar(source.clone());
      solid.forceSinglePass = true;
      const look = { solid, ghost: ghostOf(solid) };
      pictured.set(source, look);
      picturedLit.push(look.solid, look.ghost);
    }
  });
  const lit = [paint, parts.trim, parts.trimGhost, parts.glass, parts.glassGhost, ...wheels.flatMap(({ material, ghost }) => [material, ghost]), ...picturedLit];
  finishCar(paint, "paint");
  for (const material of [parts.glass, parts.glassGhost]) finishCar(material, "glass");
  const turning = new Set(wheels.flatMap(({ material, ghost }) => [material, ghost]));
  for (const material of lit) wetCar(material, turning.has(material));
  const painted = new Set<MeshStandardMaterial>();
  return {
    car, scene, paint, modelPaint, ...parts, wheels, pictured, painted,
    setEnvironment(texture) { for (const material of [...lit, ...painted]) material.envMap = texture; },
    dispose() {
      for (const material of [...lit, lamps, parts.lampsGhost, ...picturedLamps]) material.dispose();
      for (const { geometry } of wheels) geometry.dispose();
    },
  };
}

function paintVertices(geometry: BufferGeometry, color: Color, alpha?: number) {
  const { count } = geometry.attributes.position, size = alpha === undefined ? 3 : 4, colors = new Float32Array(count * size);
  for (let i = 0; i < count; i++) {
    color.toArray(colors, i * size);
    if (alpha !== undefined) colors[i * size + 3] = alpha;
  }
  geometry.setAttribute("color", new BufferAttribute(colors, size));
}

export type RemoteBody = {
  group: Group;
  paint: MeshStandardMaterial;
  lamps: Mesh;
  setLamps(braking: boolean, reversing: boolean, night?: boolean, headlights?: Lights): void;
  setBeacons(siren: Siren, seconds: number, still?: boolean): void;
  setGhost(on: boolean): void;
  dispose(): void;
};

/** A friend's car body. The group belongs at the sender's rigid body. */
export function buildRemoteBody(parts: RemoteParts, build: Build): RemoteBody {
  const body = parts.scene.getObjectByName("Body");
  if (!body) throw new Error("The car model has no body.");
  const { spec, bodyScale } = parts.car, fit = new Matrix4().compose(new Vector3(0, -spec.cgHeight, 0), new Quaternion(), new Vector3(...bodyScale));
  const root = new Group();
  root.add(body.clone(true));
  const plates = numberPlates(parts.car, build, parts.modelPaint);
  if (plates) root.add(plates);
  const merged = mergeCar(root, selectedParts(build));
  plates?.geometry.dispose();

  const sorted: Record<"paint" | "trim" | "glass" | "lamps", BufferGeometry[]> = { paint: [], trim: [], glass: [], lamps: [] };
  const pictures: { geometry: BufferGeometry; look: Look }[] = [];
  const switched: { role: string; geometry?: BufferGeometry; from: number; count: number; base: Color; light: Color }[] = [];
  let lampVertices = 0;
  for (const mesh of merged.group.children as Mesh<BufferGeometry, MeshStandardMaterial>[]) {
    const { geometry, material } = mesh, role = mesh.userData.role as string | undefined;
    const look = parts.pictured.get(material);
    if (look) pictures.push({ geometry, look });
    if (isLamp(material, role)) {
      const base = material.color.clone().multiplyScalar(0.25), { count } = geometry.attributes.position;
      const strength = AT_REST[role ?? "head"];
      paintVertices(geometry, base.clone().add(material.emissive.clone().multiplyScalar(strength)));
      if (role) switched.push({ role, geometry: look && geometry, from: look ? 0 : lampVertices, count, base, light: material.emissive });
      if (look) continue;
      lampVertices += count;
      sorted.lamps.push(geometry);
    } else if (look) continue;
    else if (material.name === parts.car.paint) sorted.paint.push(geometry);
    else if (material.transparent) {
      paintVertices(geometry, material.color, material.opacity);
      sorted.glass.push(geometry);
    } else {
      paintVertices(geometry, material.color);
      sorted.trim.push(geometry);
    }
  }

  const paint = parts.paint.clone();
  paint.color.set(build.paint);
  const paintGhost = ghostOf(paint);
  // Copies do not keep it.
  for (const material of [paint, paintGhost]) { wetCar(material); parts.painted.add(material); }
  const dressed = dress([paint, paintGhost], parts.car);
  dressed.wear(build);
  const solid = { paint, trim: parts.trim, glass: parts.glass, lamps: parts.lamps };
  const ghost = { paint: paintGhost, trim: parts.trimGhost, glass: parts.glassGhost, lamps: parts.lampsGhost };
  const names = ["paint", "trim", "glass", "lamps"] as const;
  const group = new Group();
  // The Civic has nothing see-through.
  const shown = names.filter(name => sorted[name].length);
  const looks: Look[] = [];
  const add = (geometry: BufferGeometry, look: Look) => {
    geometry.applyMatrix4(fit);
    const mesh = new Mesh<BufferGeometry, Material>(geometry, look.solid);
    group.add(mesh);
    looks.push(look);
    return mesh;
  };
  const meshes = shown.map(name => add(mergeGeometries(sorted[name]), { solid: solid[name], ghost: ghost[name] }));
  const lamps = meshes[shown.indexOf("lamps")];
  for (const { geometry, look } of pictures) meshes.push(add(geometry, look));
  // The pictured ones are in use.
  for (const geometry of Object.values(sorted).flat()) geometry.dispose();

  const color = new Color();
  const light = (role: string, strength: number) => {
    for (const part of switched) if (part.role === role) {
      const colors = (part.geometry ?? lamps.geometry).attributes.color as BufferAttribute;
      color.copy(part.light).multiplyScalar(strength).add(part.base);
      for (let i = 0; i < part.count; i++) color.toArray(colors.array, (part.from + i) * 3);
      if (part.count) {
        const start = part.from * 3, count = part.count * 3;
        if (!colors.updateRanges.some(range => range.start === start && range.count === count)) colors.addUpdateRange(start, count);
        colors.needsUpdate = true;
      }
    }
  };
  let tail: number = LAMP_LIGHT.tail, braking = false, reversing = false, head: Lights = "low";
  const beacons: Record<BeaconRole, number> = { beaconLeft: BEACON_LIGHT.off, beaconRight: BEACON_LIGHT.off };
  return {
    group, paint, lamps,
    setLamps(brake, reverse, night = false, headlights = "low") {
      const now = brake ? LAMP_LIGHT.braking : night && headlights !== "off" ? LAMP_LIGHT.tailAtNight : LAMP_LIGHT.tail;
      if (now !== tail) light("tail", tail = now);
      if (brake !== braking) light("brake", (braking = brake) ? LAMP_LIGHT.braking : 0);
      if (reverse !== reversing) light("reverse", (reversing = reverse) ? LAMP_LIGHT.reversing : 0);
      if (headlights === head) return;
      if (headlights === "off" || head === "off") light("signal", headlights === "off" ? LAMP_LIGHT.headOff : LAMP_LIGHT.signal);
      light("head", HEAD_LIGHT[head = headlights]);
    },
    setBeacons(siren, seconds, still) {
      for (const role of ["beaconLeft", "beaconRight"] as const) {
        const now = beaconLight(role, siren, seconds, still);
        if (now !== beacons[role]) light(role, beacons[role] = now);
      }
    },
    setGhost(on) { meshes.forEach((mesh, i) => { mesh.material = looks[i][on ? "ghost" : "solid"]; }); },
    dispose() {
      for (const { geometry } of meshes) geometry.dispose();
      for (const material of [paint, paintGhost]) { material.dispose(); parts.painted.delete(material); }
      dressed.dispose();
    },
  };
}

const step = new Matrix4();

/** Place of a wheel in the car's space. Indices are front pair, then rear pair. */
export function wheelMatrix({ spec }: Car, index: number, steer: number, roll: number, out: Matrix4): Matrix4 {
  out.makeRotationY(index < 2 ? steer : 0).multiply(step.makeRotationX(roll));
  if (index % 2 === 0) out.multiply(step.makeRotationY(Math.PI));
  const [x, y, z] = mountsOf(spec)[index];
  return out.setPosition(x, y - staticLengthOf(spec), z);
}
