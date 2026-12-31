"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RoundCuboidCollider,
  RigidBody,
  useAfterPhysicsStep,
  useBeforePhysicsStep,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import { Group, Quaternion, Vector3 } from "three";
import type { DrivingRoute } from "../environment/importedWorld";
import { CLIMB_LENGTH } from "../environment/climb";
import { areaAt, drivingFrame, startFrame } from "../environment/route";
import { useGameStore } from "../stores/useGameStore";
import { worldGround } from "../world/ground";
import { isHunting } from "../hunt/huntControl";
import { countJump, honk, localCar, stopLocalCar, turnBeam } from "../multiplayer/localCar";
import { spotAt, spotFrame } from "../environment/parkingSpot";
import { carBody, carPlace, movedCar } from "./carBody";
import { GroundHold } from "./groundHold";
import { RoadGrip } from "./roadGrip";
import { ParkingBrake } from "./parkingBrake";
import { RouteTracker } from "./routeTracker";
import { StartHold, startHold } from "./startHold";
import { showCrash } from "./crashJokes";
import { CrashWatch } from "./crashWatch";
import { StrayWatch } from "./strayWatch";
import { TelemetryBuffer } from "./telemetryBuffer";
import { drivingInput } from "./useDrivingInput";
import { driftScore, PHYSICS_DT } from "./driftMath";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { CarModel } from "../models/CarModel";
import { elapsed } from "../race/raceControl";
import { activeRun } from "../race/raceRun";
import { levelledCar } from "../packs/levelled";
import { ownEffect, ownTailwind, packNow } from "../packs/packControl";
import { bumpCar } from "../packs/bumpControl";
import { gripUnder, pushCar, SpinOut, strengthOf } from "../packs/packDrive";
import { safeSpeed } from "../packs/safeSpeed";
import { drivesLevelled, roadInRace, useRaceStore } from "../race/useRaceStore";
import { skiesNow } from "../weather/useWeatherStore";
import { resolveDrive } from "./driveDirection";
import { CarOrbitCamera } from "../camera/CarOrbitCamera";
import type { Vehicle } from "./vehicle";
import { TireSmoke } from "../effects/TireSmoke";
import { SkidMarks } from "../effects/SkidMarks";

type Props = {
  /** `distance` is where the car appears on the route from Sempah. Leave it out for other maps. */
  route: DrivingRoute & { distance?: number; direction?: 1 | -1 };
};

// The route position is refreshed ten times per second.
const ROUTE_STEPS = 12;
// The brakes let go and grip many times a second; the lamp stays on between.
const LAMP_TIME = 0.3;

export function CarController({ route }: Props) {
  const {
    spawn: SPAWN,
    spawnYaw: SPAWN_YAW,
    nearestFrame: nearestRoadFrame,
  } = route;
  const body = useRef<RapierRigidBody>(null);
  const visual = useRef<Group>(null);
  const wheels = useRef<(Group | null)[]>([]);
  // Another car comes with a new one of this component.
  const [{ car, first }] = useState(() => {
    const { build } = useGarageStore.getState(), car = carOf(build);
    return { car, first: drivesLevelled(useRaceStore.getState()) ? levelledCar(build.car) : car.create(build) };
  });
  const { spec } = first;
  const vehicle = useRef<Vehicle | null>(first);
  const telemetry = useRef<TelemetryBuffer | null>(null);
  if (telemetry.current == null) {
    telemetry.current = new TelemetryBuffer();
  }
  const hold = useRef<GroundHold | null>(null);
  if (hold.current == null) {
    hold.current = new GroundHold();
  }
  const [tracker] = useState(() => {
    if (route.distance === undefined) return null;
    const placed = new RouteTracker(route.distance);
    placed.place(route.distance, route.direction);
    return placed;
  });
  const [parking] = useState(() => new ParkingBrake());
  const [grip] = useState(() => new RoadGrip());
  // How wet the weather has made the road.
  const roadWet = useRef(0);
  const [stray] = useState(() => new StrayWatch());
  const [crash] = useState(() => new CrashWatch());
  const [startLine] = useState(() => new StartHold());
  const [spinOut] = useState(() => new SpinOut());
  const [runStart] = useState(() => startFrame(useGameStore.getState().runStart).spawn);
  // The last place where the car stood on something, for when it has fallen.
  const lastStood = useRef(SPAWN.clone());
  const direction = useRef<{ direction: 1 | -1; stoppedFor: number }>({
    direction: 1,
    stoppedFor: 0,
  });
  const [resumed] = useState(() => {
    const { softResetId, resumeAt } = useGameStore.getState();
    return { softResetId, score: resumeAt?.score ?? 0 };
  });
  const lastSoftResetId = useRef(resumed.softResetId);
  const sim = useRef({
    duration: 0,
    score: resumed.score,
    gear: 1,
    shiftCooldown: 0,
    routeStep: 0,
    digitalThrottle: 0,
    digitalBrake: 0,
    absLamp: 0,
    stabilityLamp: 0,
  });
  // What the driver did in the last step, for other players.
  const controls = useRef({ throttle: 0, braking: false, handbrake: false });
  // The drawn car slides between its last two places, which is wrong in the step of a jump.
  const jumped = useRef<"no" | "stepping" | "drawn">("no");
  const { world, rapier } = useRapier();

  useEffect(() => {
    const rb = body.current;
    carBody.current = rb;
    carBody.cgHeight = spec.cgHeight;
    carBody.middle = car.middle;
    carBody.spins = false;
    movedCar.place = null;
    showCrash(false);
    if (rb) {
      const at = rb.translation(), turn = rb.rotation();
      localCar.state.position = [at.x, at.y, at.z];
      localCar.state.rotation = [turn.x, turn.y, turn.z, turn.w];
      stopLocalCar();
      countJump();
      localCar.ready = true;
    }
    return () => {
      if (carBody.current === rb) carBody.current = null;
    };
  }, [car, spec]);

  // While falling, the car's own height would pick a leg further down.
  const standingAt = useCallback(
    (rb: RapierRigidBody) =>
      vehicle.current && vehicle.current.grounded >= 2
        ? new Vector3().copy(rb.translation())
        : lastStood.current,
    [],
  );

  useEffect(() => {
    const read = () => {
      const rb = body.current;
      if (!rb || !tracker) return null;
      const forward = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(rb.rotation()));
      return tracker.placeOf(standingAt(rb), forward);
    };
    carPlace.read = read;
    return () => {
      if (carPlace.read === read) carPlace.read = () => null;
    };
  }, [tracker, standingAt]);

  const forgetCrash = () => {
    crash.clear();
    showCrash(false);
  };

  const resetCarInPlace = () => {
    telemetry.current?.clear();
    const rb = body.current;
    if (!rb) return;
    const from = standingAt(rb), run = activeRun.current;
    const facing = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(rb.rotation()));
    let frame: { point: Vector3; tangent: Vector3 } = tracker?.recover(from, run?.place.direction) ?? nearestRoadFrame(from);
    // At the Papan Suhu the car stays there. In a race it goes back to the road.
    const spot = tracker && !run ? spotAt(from, facing) : null;
    if (spot) frame = spotFrame(spot);
    // A racer who left out a part of the road goes back to where they left it.
    if (tracker && run && (run.missed || run.leftOut(tracker.distance))) {
      const { distance, direction } = run.place;
      tracker.place(distance, direction);
      frame = drivingFrame(distance, direction);
    }
    const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);
    const upright = new Quaternion().setFromAxisAngle(
      new Vector3(0, 1, 0),
      yaw,
    );
    const spawnY = frame.point.y + spec.cgHeight + 0.25;
    rb.setTranslation({ x: frame.point.x, y: spawnY, z: frame.point.z }, true);
    rb.setRotation(upright, true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    rb.wakeUp();
    hold.current?.moved(rb);
    parking.set(true);
    stray.clear();
    forgetCrash();
    lastStood.current.copy(rb.translation());
    countJump();
    jumped.current = "stepping";
    restCar(useGameStore.getState().score);
  };

  const restCar = (score: number) => {
    const v = vehicle.current;
    if (!v) return;
    v.rest();
    spinOut.stop();
    direction.current = { direction: 1, stoppedFor: 0 };
    sim.current = {
      duration: 0,
      score,
      gear: 1,
      shiftCooldown: 0,
      routeStep: 0,
      digitalThrottle: 0,
      digitalBrake: 0,
      absLamp: 0,
      stabilityLamp: 0,
    };
  };

  useBeforePhysicsStep(() => {
    const rb = body.current;
    const v = vehicle.current;
    if (!rb || !v || useGameStore.getState().paused) return;
    const store = useGameStore.getState();
    if (store.softResetId !== lastSoftResetId.current) {
      lastSoftResetId.current = store.softResetId;
      resetCarInPlace();
      return;
    }
    const position = rb.translation(), effect = ownEffect(packNow());
    const spinning = tracker !== null && spinOut.on(rb, effect.spin);
    carBody.spins = spinning;
    if (movedCar.place) {
      const { distance, direction, jump } = movedCar.place;
      tracker?.place(distance, direction);
      movedCar.place = null;
      if (jump) {
        restCar(sim.current.score);
        countJump();
        jumped.current = "stepping";
      }
      lastStood.current.copy(position);
      sim.current.routeStep = 0;
      hold.current?.moved(rb);
      const { x, z } = rb.linvel();
      parking.set(Math.hypot(x, z) < 0.5);
      stray.clear();
      forgetCrash();
      startLine.release();
    }
    const measuring = sim.current.routeStep++ % ROUTE_STEPS === 0;
    if (measuring) roadWet.current = skiesNow(position.y, null).wet;
    if (tracker && measuring) {
      const at = new Vector3().copy(position);
      tracker.follow(
        at,
        rb.linvel(),
        v.forwardSpeed,
        ROUTE_STEPS * PHYSICS_DT,
      );
      const { distance } = tracker;
      activeRun.current?.follow(distance, spinning ? v.speed : v.forwardSpeed, elapsed());
      telemetry.current?.write({
        routeDistance: distance,
        area: areaAt(distance),
        fromStart: Math.hypot(position.x - runStart.x, position.z - runStart.z),
      });
      const loaded = worldGround.ready(position.x, position.z);
      if (stray.step(tracker.off, ROUTE_STEPS * PHYSICS_DT, loaded ? at : undefined)) {
        store.resetInPlace();
        return;
      }
    }
    localCar.held = hold.current?.step(rb, worldGround.ready(position.x, position.z)) ?? false;
    if (localCar.held) return;
    if (v.grounded >= 2) lastStood.current.copy(position);
    if (position.y < lastStood.current.y - 25) {
      // Off the mountain or beyond the built ground.
      store.resetInPlace();
      return;
    }
    const dt = PHYSICS_DT;
    const state = sim.current;
    const waiting = startHold.on;

    // Throttle input: analog triggers (gamepad) are directly mapped with progressive curves.
    // Digital keys (W / Up Arrow) and UI touch/click buttons ramp progressively so quick clicks ("clicking a lil bit")
    // give fine 10-25% modulation instead of slamming 100% instantly!
    let rawThrottle: number;
    if (drivingInput.throttleAxis > 0.02) {
      rawThrottle = drivingInput.throttleAxis;
      state.digitalThrottle = rawThrottle;
    } else if (drivingInput.throttle) {
      state.digitalThrottle = Math.min(1, state.digitalThrottle + 3.2 * dt);
      rawThrottle = Math.pow(state.digitalThrottle, 1.45);
    } else {
      state.digitalThrottle = Math.max(0, state.digitalThrottle - 5.5 * dt);
      rawThrottle =
        state.digitalThrottle > 0.01
          ? Math.pow(state.digitalThrottle, 1.45)
          : 0;
    }

    let rawBrake: number;
    if (drivingInput.brakeAxis > 0.02) {
      rawBrake = drivingInput.brakeAxis;
      state.digitalBrake = rawBrake;
    } else if (drivingInput.brake) {
      state.digitalBrake = Math.min(1, state.digitalBrake + 4.0 * dt);
      rawBrake = Math.pow(state.digitalBrake, 1.3);
    } else {
      state.digitalBrake = Math.max(0, state.digitalBrake - 6.5 * dt);
      rawBrake =
        state.digitalBrake > 0.01 ? Math.pow(state.digitalBrake, 1.3) : 0;
    }

    if (waiting) rawBrake = 0;
    if (spinning) rawThrottle = rawBrake = 0;
    const drive = resolveDrive(
      direction.current,
      rawThrottle,
      rawBrake,
      v.forwardSpeed,
      v.speed,
      dt,
    );
    direction.current = {
      direction: drive.direction,
      stoppedFor: drive.stoppedFor,
    };
    state.shiftCooldown = Math.max(0, state.shiftCooldown - dt);
    if (drive.direction === -1) state.gear = -1;
    else if (state.gear === -1) {
      state.gear = 1;
      state.shiftCooldown = v.shift.wait;
    }
    if (drive.direction === 1 && state.shiftCooldown === 0 && v.grounded >= 3) {
      const gear = waiting ? 1 : v.nextGear(v.speed, state.gear, drive.throttle);
      if (gear !== state.gear) {
        state.gear = gear;
        state.shiftCooldown = v.shift.wait;
      }
    }

    // Prefer analog stick steering; fallback to digital keys
    const steer = spinning ? 0 :
      Math.abs(drivingInput.steerAxis) > 0.02
        ? drivingInput.steerAxis
        : Number(drivingInput.left) - Number(drivingInput.right);

    const isHandbrake = !spinning &&
      (drivingInput.handbrake || drivingInput.controllerHandbrake);

    controls.current.throttle = drive.throttle;
    controls.current.braking = drive.braking || isHandbrake;
    controls.current.handbrake = isHandbrake;

    const { turbo, slide } = effect;
    v.surface = gripUnder(grip.follow(roadWet.current, dt, v.speed < 0.5, roadInRace(useRaceStore.getState())), slide);
    v.strength = strengthOf(ownTailwind());
    const touched = rawThrottle > 0 || rawBrake > 0 || isHandbrake;
    v.step(
      rb,
      world,
      rapier,
      {
        steer,
        throttle: drive.throttle,
        direction: drive.direction,
        braking: spinning ? 0 : parking.step(touched, drive.braking ? drive.brakeAmount || 1 : 0, v.speed),
        handbrake: isHandbrake,
        gear: state.gear,
        shifting: state.shiftCooldown > v.shift.wait - v.shift.gap,
        assistLevel: useGameStore.getState().assistLevel,
      },
      dt,
    );
    if (spinning) spinOut.guide(rb, dt);
    else if (tracker && !waiting && drive.direction === 1 && !drive.braking && !isHandbrake && v.grounded >= 3)
      pushCar(rb, new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(rb.rotation())), { turbo, speed: v.forwardSpeed, limit: safeSpeed(tracker.distance - CLIMB_LENGTH, v.surface), dt });
    if (tracker) bumpCar(rb, car, spinning, dt);
    if (waiting) startLine.step(rb);
    else {
      startLine.release();
      showCrash(crash.step(rb.translation(), v.upright, isHandbrake ? 0 : drive.throttle, dt));
    }
    state.absLamp = v.aids.abs ? LAMP_TIME : Math.max(0, state.absLamp - dt);
    state.stabilityLamp = v.aids.stability ? LAMP_TIME : Math.max(0, state.stabilityLamp - dt);
    const score = driftScore(
      car.drifts ? v.beta : 0,
      v.speed,
      state.duration,
      dt,
      v.grounded,
      v.forwardSpeed,
    );
    state.duration = score.active ? state.duration + dt : 0;
    // The score of free driving waits while a race is on.
    if (activeRun.current) activeRun.current.slide(score.points, v.speed * dt);
    else state.score += score.points;
    const mapPosition = rb.translation();
    const mapRotation = rb.rotation();
    telemetry.current?.write({
      positionX: mapPosition.x,
      positionZ: mapPosition.z,
      heading: Math.atan2(
        2 * (mapRotation.x * mapRotation.z + mapRotation.w * mapRotation.y),
        2 * (mapRotation.x ** 2 + mapRotation.y ** 2) - 1,
      ),
      speed: v.speed * 3.6,
      signedSpeed: v.forwardSpeed,
      braking: drive.braking || isHandbrake,
      gear: state.gear,
      rpm: v.rpm,
      boost: v.boost,
      throttle: drive.throttle,
      tireSlip: v.tireSlip,
      angle: (v.beta * 180) / Math.PI,
      score: state.score,
      multiplier: score.multiplier,
      drifting: score.active,
      grounded: v.grounded,
      // Of the road itself: spilled tea does not make it wet.
      grip: grip.grip,
      abs: state.absLamp > 0,
      stability: state.stabilityLamp > 0,
    });
  });

  useAfterPhysicsStep(() => {
    jumped.current = jumped.current === "stepping" ? "drawn" : "no";
  });

  const shareCar = (v: Vehicle) => {
    const rb = body.current, drawn = visual.current?.parent;
    if (!rb || !drawn) return;
    const { state } = localCar;
    const at = jumped.current === "no" ? drawn.position : rb.translation();
    const turn = jumped.current === "no" ? drawn.quaternion : rb.rotation();
    state.position[0] = at.x; state.position[1] = at.y; state.position[2] = at.z;
    state.rotation[0] = turn.x; state.rotation[1] = turn.y; state.rotation[2] = turn.z; state.rotation[3] = turn.w;
    state.steer = v.steer;
    state.rpm = v.rpm;
    state.braking = controls.current.braking;
    state.handbrake = controls.current.handbrake;
    honk(drivingInput.horn || drivingInput.controllerHorn, performance.now());
    turnBeam(drivingInput.highBeam || drivingInput.controllerHighBeam, performance.now(), isHunting());
    state.reversing = sim.current.gear === -1;
    state.routeDistance = tracker ? tracker.distance : null;
    if (localCar.held || useGameStore.getState().paused) {
      stopLocalCar();
      return;
    }
    const speed = rb.linvel(), spin = rb.angvel();
    state.velocity[0] = speed.x; state.velocity[1] = speed.y; state.velocity[2] = speed.z;
    state.spin[0] = spin.x; state.spin[1] = spin.y; state.spin[2] = spin.z;
    state.throttle = controls.current.throttle;
    state.rearOmega = v.wheels[2].omega;
    state.contacts = v.wheels.reduce((bits, wheel, i) => (wheel.contact ? bits | (1 << i) : bits), 0);
  };

  useFrame((_, delta) => {
    telemetry.current?.flush(useGameStore.setState);
    const v = vehicle.current;
    if (!v) return;
    wheels.current.forEach((wheel, index) => {
      if (!wheel) return;
      wheel.position.y = v.mounts[index][1] - v.wheels[index].length;
      wheel.rotation.y = index < 2 ? v.steer : 0;
      if (!useGameStore.getState().paused && wheel.children[0])
        wheel.children[0].rotation.x += v.wheels[index].omega * delta;
    });
    shareCar(v);
    // After physics (-3) and before the follow camera (-2), which reads speed.
  }, -2.5);

  return (
    <>
      <RigidBody
        ref={body}
        position={[SPAWN.x, SPAWN.y + spec.cgHeight + 0.25, SPAWN.z]}
        rotation={[0, SPAWN_YAW, 0]}
        colliders={false}
        angularDamping={0.15}
        canSleep={false}
      >
        {/* Collider-local COM offsets put the actual mass center at the body origin. */}
        <RoundCuboidCollider
          args={[...car.floor.half, 0.05]}
          position={[0, car.floor.y, car.middle]}
          friction={0.2}
          restitution={0.02}
          massProperties={{
            mass: spec.mass,
            centerOfMass: { x: 0, y: 0.03 - car.floor.y, z: -car.middle },
            principalAngularInertia: spec.inertia,
            angularInertiaLocalFrame: { x: 0, y: 0, z: 0, w: 1 },
          }}
        />
        <CuboidCollider
          args={car.cabin.half}
          position={[0, car.cabin.y, car.cabin.z]}
          mass={0}
          friction={0.25}
        />
        <group ref={visual}>
          <CarModel wheels={wheels} />
        </group>
        <CarOrbitCamera car={visual} />
      </RigidBody>
      <TireSmoke vehicle={vehicle} />
      <SkidMarks vehicle={vehicle} />
    </>
  );
}
