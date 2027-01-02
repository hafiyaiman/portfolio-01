"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RoundCuboidCollider,
  RigidBody,
  useAfterPhysicsStep,
  useBeforePhysicsStep,
  useFilterContactPair,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import { Group, Quaternion, Vector3 } from "three";
import { breakaway, endBreak, mayBreak, startBreak, stepFall } from "../breakaway/breakControl";
import { findBreak, throwCar } from "../breakaway/findBreak";
import type { DrivingRoute } from "../environment/importedWorld";
import { CLIMB_LENGTH } from "../environment/climb";
import { areaAt, drivingFrame, startFrame } from "../environment/route";
import { useGameStore } from "../stores/useGameStore";
import { worldGround } from "../world/ground";
import { isHunting } from "../hunt/huntControl";
import { countJump, honk, localCar, stopLocalCar, turnBeam } from "../multiplayer/localCar";
import { spotAt, spotFrame } from "../environment/parkingSpot";
import { carBody, carPlace, movedCar } from "./carBody";
import { shiftsByHand } from "./gears";
import { GroundHold } from "./groundHold";
import { RoadGrip } from "./roadGrip";
import { ParkingBrake } from "./parkingBrake";
import { placeCar } from "./placeCar";
import { RouteTracker } from "./routeTracker";
import { StartHold, startHold } from "./startHold";
import { showCrash } from "./crashJokes";
import { CrashWatch } from "./crashWatch";
import { StrayWatch } from "./strayWatch";
import { TelemetryBuffer } from "./telemetryBuffer";
import { drivingInput, steering } from "./useDrivingInput";
import { clamp, driftScore, PHYSICS_DT } from "./driftMath";
import { carOf } from "../garage/cars";
import { isPolice, type Build } from "../garage/catalog";
import { push } from "../packs/bump";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { ChaseBodies } from "../chase/chaseBodies";
import { chaseContactScene, chaseTargets } from "../chase/chaseContacts";
import { pursuitImpact, recordPursuitImpact, type PursuitImpacts } from "../chase/chaseImpact";
import { takeChaseCorrection, takeChaseImpacts, useChaseStore } from "../chase/useChaseStore";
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
import { Transmission } from "./transmission";
import { CarOrbitCamera } from "../camera/CarOrbitCamera";
import { OnboardCamera } from "../camera/OnboardCamera";
import { DriftCamera } from "../camera/DriftCamera";
import type { Vehicle } from "./vehicle";
import { TireSmoke } from "../effects/TireSmoke";
import { SkidMarks } from "../effects/SkidMarks";
import { ContactSparks } from "../effects/ContactSparks";
import { inTandem } from "../tandem/tandemControl";
import { stepTandem } from "../tandem/tandemPhysics";

type Props = {
  /** `distance` is where the car appears on the route from Sempah. Leave it out for other maps. */
  route: DrivingRoute & { distance?: number; direction?: 1 | -1 };
  buildOverride?: Build;
  impacts?: PursuitImpacts;
};

// The route position is refreshed ten times per second.
const ROUTE_STEPS = 12;
// The brakes let go and grip many times a second; the lamp stays on between.
const LAMP_TIME = 0.3;
// Metres that a car may fall into the gaung before it is brought back.
const DEEPEST = 200;

export function CarController({ route, buildOverride, impacts }: Props) {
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
    const build = buildOverride ?? useGarageStore.getState().build, car = carOf(build);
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
  const [transmission] = useState(() => new Transmission());
  const [resumed] = useState(() => {
    const { softResetId, resumeAt } = useGameStore.getState();
    return { softResetId, score: resumeAt?.score ?? 0 };
  });
  const lastSoftResetId = useRef(resumed.softResetId);
  const sim = useRef({
    duration: 0,
    score: resumed.score,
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
  const [chaseBodies] = useState(() => new ChaseBodies(world, rapier));
  useFilterContactPair(chaseBodies.filterContactPair);
  useLayoutEffect(() => {
    chaseContactScene.bodies = chaseBodies;
    return () => {
      if (chaseContactScene.bodies === chaseBodies) chaseContactScene.bodies = null;
      chaseBodies.clear();
    };
  }, [chaseBodies]);
  // The motion that the car went into this step with. Null when it was not driven.
  const went = useRef<{ speed: { x: number; y: number; z: number }; spin: { x: number; y: number; z: number } } | null>(null);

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
      endBreak(false);
    };
  }, [car, spec]);

  // While falling, the car's own height would pick a leg further down, and so would the place where it landed.
  const standingAt = useCallback(
    (rb: RapierRigidBody) =>
      vehicle.current && vehicle.current.grounded >= 2 && !breakaway.current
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
    run?.resetDirection();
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
    endBreak(true);
    countJump();
    jumped.current = "stepping";
    restCar(useGameStore.getState().score);
  };

  const restCar = (score: number) => {
    const v = vehicle.current;
    if (!v) return;
    v.rest();
    spinOut.stop();
    transmission.rest();
    drivingInput.shift = 0;
    sim.current = {
      duration: 0,
      score,
      routeStep: 0,
      digitalThrottle: 0,
      digitalBrake: 0,
      absLamp: 0,
      stabilityLamp: 0,
    };
  };

  useBeforePhysicsStep(() => {
    went.current = null;
    const rb = body.current;
    const v = vehicle.current;
    if (!rb || !v || useGameStore.getState().paused) return;
    const store = useGameStore.getState();
    if (store.softResetId !== lastSoftResetId.current) {
      lastSoftResetId.current = store.softResetId;
      chaseBodies.clear();
      resetCarInPlace();
      return;
    }
    const correction = takeChaseCorrection();
    if (correction) {
      chaseBodies.clear();
      placeCar(correction.at, 0, correction.way, true);
    }
    const position = rb.translation(), effect = ownEffect(packNow());
    const spinning = tracker !== null && spinOut.on(rb, effect.spin);
    carBody.spins = spinning;
    if (movedCar.place) {
      activeRun.current?.resetDirection();
      const { distance, direction, jump } = movedCar.place;
      tracker?.place(distance, direction);
      movedCar.place = null;
      endBreak(false);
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
    // A car in the gaung belongs to the place where it left the road.
    if (tracker && measuring && !breakaway.current) {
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
    if (localCar.held) {
      chaseBodies.clear();
      return;
    }
    const falling = breakaway.current !== null;
    if (falling) stepFall(position, v.speed, v.grounded, v.upright, PHYSICS_DT);
    else if (v.grounded >= 2) lastStood.current.copy(position);
    if (position.y < lastStood.current.y - (falling ? DEEPEST : 25)) {
      // Off the mountain or beyond the built ground.
      store.resetInPlace();
      return;
    }
    const dt = PHYSICS_DT;
    const state = sim.current;
    const { view: chase, dismissed } = useChaseStore.getState();
    const participant = chase?.drivers.find(person => person.slot === useRoomStore.getState().slot);
    const waiting = startHold.on || (chase?.phase === "countdown" && participant?.outcome === "driving");
    const sidelined = !!participant && participant.outcome !== "left" &&
      (chase?.phase === "running" && participant.outcome !== "driving" ||
        chase?.phase === "finished" && dismissed !== chase.id && (!chase.captureFinished || participant.outcome !== "driving"));
    if (chase?.phase === "running" && participant?.outcome === "driving") {
      const now = performance.now(), fallback = { x: 0, z: 0 };
      chaseBodies.sync(rb, car, chaseTargets(rb, chase), dt, now);
      let yaw = 0;
      for (const hit of takeChaseImpacts(now)) {
        if (chaseBodies.touched(hit.against, now)) continue;
        fallback.x += hit.x;
        fallback.z += hit.z;
        yaw += hit.yaw;
      }
      const scale = 1 / Math.max(1, Math.hypot(fallback.x, fallback.z) / 18);
      if (fallback.x || fallback.z) push(rb, { x: fallback.x * scale, z: fallback.z * scale });
      if (yaw) {
        const { x, y, z } = rb.angvel();
        rb.setAngvel({ x, y: y + clamp(yaw, -2, 2), z }, true);
      }
    } else chaseBodies.clear();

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
    if (spinning || sidelined) rawThrottle = rawBrake = 0;
    const manual = shiftsByHand();
    const drive = transmission.step(v, { throttle: rawThrottle, brake: rawBrake }, manual, drivingInput.shift, waiting, dt);
    drivingInput.shift = 0;

    const steer = spinning || sidelined ? 0 : steering();

    const isHandbrake = sidelined || !spinning &&
      (drivingInput.handbrake || drivingInput.controllerHandbrake);

    controls.current.throttle = drive.throttle;
    // The handbrake lights no brake lamps.
    controls.current.braking = drive.braking;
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
        gear: transmission.gear,
        shifting: transmission.isShifting(v.shift),
        engineBraking: manual,
        assistLevel: useGameStore.getState().assistLevel,
      },
      dt,
    );
    if (spinning) spinOut.guide(rb, dt);
    else if (tracker && !waiting && drive.direction === 1 && !drive.braking && !isHandbrake && v.grounded >= 3)
      pushCar(rb, new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(rb.rotation())), { turbo, speed: v.forwardSpeed, limit: safeSpeed(tracker.distance - CLIMB_LENGTH, v.surface), dt });
    if (tracker) bumpCar(rb, car, spinning, dt);
    stepTandem(rb, spec.mass, v.grounded, dt);
    if (waiting) startLine.step(rb);
    else {
      startLine.release();
      if (falling) forgetCrash();
      else showCrash(crash.step(rb.translation(), v.upright, isHandbrake ? 0 : drive.throttle, dt));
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
    // The score of free driving waits while a race or a tandem is on.
    if (activeRun.current) activeRun.current.slide(score.points, v.speed * dt);
    else if (!inTandem()) state.score += score.points;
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
      gear: transmission.gear,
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
    went.current = { speed: rb.linvel(), spin: rb.angvel() };
  });

  useAfterPhysicsStep(() => {
    const now = performance.now();
    chaseBodies.record(now);
    const rb = body.current, motion = went.current;
    if (impacts && rb && motion && !breakaway.current) {
      const hit = pursuitImpact(world, rb, motion.speed, now);
      if (hit) recordPursuitImpact(impacts, hit);
    }
    if (rb && motion && tracker && !breakaway.current) {
      const gap = findBreak({ world, rapier }, rb, motion.speed);
      if (gap && mayBreak()) {
        startBreak(gap, car.name);
        throwCar(rb, gap, motion.spin);
      }
    }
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
    honk(drivingInput.horn || drivingInput.controllerHorn, performance.now(), isPolice(buildOverride ?? useGarageStore.getState().build));
    if (buildOverride && useChaseStore.getState().view?.phase === "running") state.siren = 2;
    turnBeam(drivingInput.highBeam || drivingInput.controllerHighBeam, performance.now(), isHunting());
    state.reversing = transmission.gear === -1;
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
          <CarModel wheels={wheels} build={buildOverride} />
        </group>
        <CarOrbitCamera car={visual} />
        <OnboardCamera car={visual} />
        <DriftCamera car={visual} />
      </RigidBody>
      <TireSmoke vehicle={vehicle} />
      <SkidMarks vehicle={vehicle} />
      {impacts && <ContactSparks impacts={impacts} />}
    </>
  );
}
