import { MathUtils, Quaternion } from "three";
import { boxOf, touch } from "../packs/contactBox.ts";
import type { PhysicsContext } from "../physics/vehicle.ts";

type World = PhysicsContext["world"];
type Rapier = PhysicsContext["rapier"];
type Body = ReturnType<World["createRigidBody"]>;
type Collider = ReturnType<World["createCollider"]>;
type XYZ = { x: number; y: number; z: number };
type Rotation = XYZ & { w: number };
type ContactShape = Parameters<typeof boxOf>[3];

export type ChaseBodyTarget = {
  slot: number;
  position: XYZ;
  rotation: Rotation;
  velocity: XYZ;
  spin: XYZ;
  jumps: number;
  shape: { half: [number, number, number]; y: number; middle: number; mass: number; inertia: XYZ };
};

type Proxy = { body: Body; collider: Collider; jumps: number; shape: ChaseBodyTarget["shape"]; reactUntil: number };

export const CHASE_BODY_GROUP = 0x8000;
const CONTACT_MEMORY_MS = 380;
const REACTION_MS = 115;
const identity = { x: 0, y: 0, z: 0, w: 1 };
const correctedTurn = new Quaternion();
const targetTurn = new Quaternion();
const correction = (metres: number) => Math.max(-5, Math.min(5, metres * 7));

/** Nearby remote cars have their own finite mass so Rapier can transfer momentum in both directions. */
export class ChaseBodies {
  private readonly proxies = new Map<number, Proxy>();
  private readonly proxyColliders = new Set<number>();
  private readonly contacts = new Map<number, number>();
  private driver: Body | null = null;
  private driverShape: ContactShape | null = null;
  private hadCcd = false;
  private ccdSubsteps = 1;

  constructor(world: World, rapier: Rapier) {
    this.world = world;
    this.rapier = rapier;
  }

  private readonly world: World;
  private readonly rapier: Rapier;

  sync(driver: Body, shape: ContactShape, targets: ChaseBodyTarget[], dt: number, now: number) {
    if (this.driver !== driver) {
      this.clear();
      this.driver = driver;
      this.driverShape = shape;
      this.hadCcd = driver.isCcdEnabled();
      driver.enableCcd(true);
      this.ccdSubsteps = this.world.integrationParameters.maxCcdSubsteps;
      this.world.integrationParameters.maxCcdSubsteps = Math.max(this.ccdSubsteps, 4);
    }

    const slots = new Set(targets.map(target => target.slot));
    for (const [slot, proxy] of this.proxies) if (!slots.has(slot)) this.remove(slot, proxy);
    for (const target of targets) this.move(target, dt, now);
  }

  /** Predicted bodies can push the driver. Scenery and other remote predictions belong to their own simulations. */
  filterContactPair = (a: number, b: number, bodyA: number, bodyB: number) => {
    const aIsProxy = this.proxyColliders.has(a), bIsProxy = this.proxyColliders.has(b);
    if (!aIsProxy && !bIsProxy) return null;
    const driver = this.driver?.handle;
    return (aIsProxy && bodyB === driver) || (bIsProxy && bodyA === driver)
      ? this.rapier.SolverFlags.COMPUTE_IMPULSE : this.rapier.SolverFlags.EMPTY;
  };

  private remove(slot: number, proxy: Proxy) {
    this.proxyColliders.delete(proxy.collider.handle);
    if (proxy.body.isValid()) this.world.removeRigidBody(proxy.body);
    this.proxies.delete(slot);
    this.contacts.delete(slot);
  }

  private move({ slot, position, rotation, velocity, spin, jumps, shape }: ChaseBodyTarget, dt: number, now: number) {
    let proxy = this.proxies.get(slot);
    if (proxy && proxy.shape !== shape) {
      this.remove(slot, proxy);
      proxy = undefined;
    }
    if (!proxy) {
      const { x, y, z } = position;
      const body = this.world.createRigidBody(this.rapier.RigidBodyDesc.dynamic()
        .setGravityScale(0).setCcdEnabled(true).setCanSleep(false)
        .setTranslation(x, y, z).setRotation(rotation).setLinvel(velocity.x, velocity.y, velocity.z).setAngvel(spin)
        .setAdditionalMassProperties(shape.mass, { x: 0, y: 0.03, z: 0 }, shape.inertia, identity));
      const [wide, height, long] = shape.half;
      const collider = this.world.createCollider(this.rapier.ColliderDesc.roundCuboid(wide, height, long, 0.04)
        .setTranslation(0, shape.y, shape.middle).setMass(0).setFriction(0.18).setRestitution(0.08)
        .setCollisionGroups((CHASE_BODY_GROUP << 16 | 0xffff) >>> 0)
        .setActiveHooks(this.rapier.ActiveHooks.FILTER_CONTACT_PAIRS), body);
      this.proxyColliders.add(collider.handle);
      this.proxies.set(slot, { body, collider, jumps, shape, reactUntil: -Infinity });
      return;
    }

    const at = proxy.body.translation();
    const dx = position.x - at.x, dy = position.y - at.y, dz = position.z - at.z;
    const jumped = proxy.jumps !== jumps;
    // Let the result of a contact play out while its updated position is in flight.
    if (!jumped && now < proxy.reactUntil) return;

    if (jumped || Math.hypot(dx, dy, dz) > 4) {
      proxy.body.setTranslation(position, true);
      proxy.body.setRotation(rotation, true);
      proxy.body.setLinvel(velocity, true);
      proxy.jumps = jumps;
      proxy.reactUntil = -Infinity;
      this.contacts.delete(slot);
    } else {
      proxy.body.setLinvel({ x: velocity.x + correction(dx), y: velocity.y + correction(dy), z: velocity.z + correction(dz) }, true);
      proxy.body.setRotation(correctedTurn.copy(proxy.body.rotation()).slerp(targetTurn.copy(rotation), 1 - Math.exp(-dt * 12)), true);
    }
    proxy.body.setAngvel(spin, true);
  }

  bodyOf(slot: number) { return this.proxies.get(slot)?.body; }

  /** Keep the physical pose at bumper range, and blend to the tracked pose before contact is possible. */
  trafficPoseWeight(at: XYZ) {
    const own = this.driver?.translation();
    return own ? 1 - MathUtils.smoothstep(Math.hypot(at.x - own.x, at.y - own.y, at.z - own.z), 5.3, 9) : 0;
  }

  private separate(driver: Body, shape: ContactShape, proxy: Proxy, solverContact: boolean) {
    const at = driver.translation(), there = proxy.body.translation();
    if (Math.abs(at.x - there.x) > 5 || Math.abs(at.z - there.z) > 5 || (!solverContact && Math.abs(at.y - there.y) > 0.45)) return;
    const own = boxOf(at, driver.rotation(), driver.linvel(), shape);
    const other = boxOf(there, proxy.body.rotation(), proxy.body.linvel(), { middle: proxy.shape.middle, floor: proxy.shape });
    const overlap = touch(own, other);
    // CCD may clamp movement a step before the regular contact manifold exists. Keep some
    // contact depth for Rapier's next step so it can still exchange the collision impulse.
    if (!overlap || overlap.depth <= (solverContact ? 0.12 : 0.26)) return;

    // Resolve any remaining deep overlap from the step without adding a second velocity impulse.
    const amount = Math.min(0.55, overlap.depth - 0.08);
    const ownShare = proxy.shape.mass / (driver.mass() + proxy.shape.mass);
    const x = overlap.x * amount, z = overlap.z * amount;
    driver.setTranslation({ x: at.x + x * ownShare, y: at.y, z: at.z + z * ownShare }, true);
    proxy.body.setTranslation({ x: there.x - x * (1 - ownShare), y: there.y, z: there.z - z * (1 - ownShare) }, true);
  }

  record(now: number) {
    const driver = this.driver, shape = this.driverShape;
    if (!driver || !shape) return;
    for (const [slot, proxy] of this.proxies) {
      let touchDriver = false;
      this.world.contactPairsWith(proxy.collider, other => {
        if (other.parent()?.handle !== driver.handle) return;
        this.world.contactPair(proxy.collider, other, manifold => {
          for (let i = 0; i < manifold.numSolverContacts(); i++) {
            if (manifold.solverContactDist(i) <= 0.045) { touchDriver = true; break; }
          }
        });
      });
      if (touchDriver) {
        if (now - (this.contacts.get(slot) ?? -Infinity) > REACTION_MS) proxy.reactUntil = now + REACTION_MS;
        this.contacts.set(slot, now);
      }
      this.separate(driver, shape, proxy, touchDriver);
    }
  }

  touched(slot: number | undefined, now: number) {
    if (slot !== undefined) return now - (this.contacts.get(slot) ?? -Infinity) <= CONTACT_MEMORY_MS;
    return [...this.contacts.values()].some(time => now - time <= CONTACT_MEMORY_MS);
  }

  clear() {
    if (this.driver) {
      this.world.integrationParameters.maxCcdSubsteps = this.ccdSubsteps;
      if (this.driver.isValid()) this.driver.enableCcd(this.hadCcd);
    }
    for (const [slot, proxy] of this.proxies) this.remove(slot, proxy);
    this.driver = null;
    this.driverShape = null;
    this.contacts.clear();
  }
}
