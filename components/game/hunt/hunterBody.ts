import { Group, InstancedMesh, Matrix4, Vector3, type Object3D, type Texture } from "three";
import { DEFAULT_BUILD } from "../garage/catalog.ts";
import { CARS, type Car } from "../garage/cars.ts";
import { daylight } from "../graphics/nightLights.ts";
import { FriendLights } from "../multiplayer/friendLights.ts";
import { buildRemoteBody, createRemoteParts, wheelMatrix, type RemoteBody, type RemoteParts } from "../multiplayer/remoteModel.ts";
import { newPose } from "../multiplayer/remoteTrack.ts";
import type { Hunter } from "./hunter.ts";
import type { Phantom } from "./scares.ts";
import { standAt } from "./huntRoad.ts";

const FILES = ["/models/beetle-low.glb?v=1"];
/** An old Beetle. It is not one of CARS, so nobody can choose it. */
export const HUNTER: Car = {
  ...CARS.saga, maker: "Volkswagen", name: "Beetle", short: "Beetle",
  files: { full: FILES, medium: FILES, low: FILES }, paint: "Beetle paint",
  beam: { y: 0.6, z: 1.91 },
  spec: { ...CARS.saga.spec, wheelbase: 2.4, frontTrack: 1.332, rearTrack: 1.332, radius: 0.316, frontWeight: 0.42 },
};
/** Lies over the worn yellow of its picture. */
const PAINT = "#bcb392", WORN = { roughness: 0.7, metalness: 0.1 };
/** So that the windows catch what little light the night sky has. Without it they look like holes. */
const SHEEN = 5;
const DIM = 0.75;

export type Seen = Hunter | Phantom;

/** Where it is, for the sound. */
export const hunterPose = newPose();

const ONE = new Vector3(1, 1, 1), NONE = new Matrix4().makeScale(0, 0, 0), matrix = new Matrix4(), place = new Matrix4();

/** The Yellow Car, built like a friend's car. */
export class HunterBody {
  readonly group = new Group();
  readonly lights = new FriendLights();
  private readonly parts: RemoteParts;
  private readonly body: RemoteBody;
  /** Solid and see-through ones in turn. */
  private readonly wheels: InstancedMesh[];
  private jumps = -1;
  private at = 0;
  private roll = 0;

  constructor(model: Object3D) {
    this.parts = createRemoteParts(model, HUNTER);
    this.body = buildRemoteBody(this.parts, { ...DEFAULT_BUILD, car: HUNTER.id, paint: PAINT });
    Object.assign(this.body.paint, WORN);
    this.parts.glass.envMapIntensity = this.parts.glassGhost.envMapIntensity = SHEEN;
    this.wheels = this.parts.wheels.flatMap(({ geometry, material, ghost }) => [material, ghost].map(material => new InstancedMesh(geometry, material, 4)));
    this.group.add(this.body.group, ...this.wheels);
    this.group.traverse(object => { object.frustumCulled = false; });
    this.hide();
  }

  setEnvironment(texture: Texture) { this.parts.setEnvironment(texture); }

  /** Drawn, but too small to see, so that its shaders are ready when it comes. */
  hide() {
    this.body.group.scale.setScalar(0);
    for (const wheel of this.wheels) {
      for (let i = 0; i < 4; i++) wheel.setMatrixAt(i, NONE);
      wheel.instanceMatrix.needsUpdate = true;
    }
  }

  put(hunter: Seen) {
    const { spec } = HUNTER, { point, rotation } = standAt(hunter.at, hunter.aside, hunter.way, spec.cgHeight);
    if (this.jumps !== hunter.jumps) {
      this.jumps = hunter.jumps;
      this.at = hunter.at;
    }
    this.roll = (this.roll + (hunter.at - this.at) * hunter.way / spec.radius) % (Math.PI * 2);
    this.at = hunter.at;
    hunterPose.velocity.set(0, 0, hunter.speed).applyQuaternion(rotation);
    hunterPose.position.copy(point);
    hunterPose.rotation.copy(rotation);
    if ("seen" in hunter && hunter.seen === "none") return this.hide();
    const { group } = this.body;
    group.position.copy(point);
    group.quaternion.copy(rotation);
    group.scale.setScalar(1);
    this.body.setLamps(hunter.phase === "parked" || hunter.braking, false, true, hunter.lights);
    place.compose(point, rotation, ONE);
    for (const wheel of this.wheels) {
      for (let i = 0; i < 4; i++) wheel.setMatrixAt(i, wheelMatrix(HUNTER, i, 0, this.roll, matrix).premultiply(place));
      wheel.instanceMatrix.needsUpdate = true;
    }
  }

  show(on: boolean) { this.group.visible = on; }

  /** The camera behind the player can sit in the middle of it. */
  setGhost(on: boolean) {
    this.body.setGhost(on);
    this.wheels.forEach((wheel, i) => { wheel.visible = (i % 2 === 1) === on; });
  }

  /** Turns the glare of its lamps to whoever looks. */
  shine(hunter: Seen | null, eye: Parameters<FriendLights["add"]>[6], density: number) {
    this.lights.begin();
    if (hunter && hunter.lights !== "off") this.lights.add(hunterPose, HUNTER, hunter.lights, daylight.night, true, DIM, eye, density);
    this.lights.end();
  }

  dispose() {
    this.body.dispose();
    for (const wheel of this.wheels) wheel.dispose();
    this.parts.dispose();
    this.lights.dispose();
  }
}
