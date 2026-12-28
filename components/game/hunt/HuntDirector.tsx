"use client";

import { Suspense, useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Quaternion, Vector3 } from "three";
import { drivingFrame } from "../environment/route";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { LoadBoundary } from "../models/LoadBoundary";
import { localCar } from "../multiplayer/localCar";
import { carBody } from "../physics/carBody";
import { placeCar } from "../physics/placeCar";
import { startHold } from "../physics/startHold";
import { drivingInput } from "../physics/useDrivingInput";
import { notifyCameraReset, useGameStore } from "../stores/useGameStore";
import { worldGround } from "../world/ground";
import { DarkLamps, streetLamps } from "./darkLamps";
import { canHunt, endHunt, hunt, leaveHunt, startHunt, useHuntStore } from "./huntControl";
import { asideAt, huntRoad, standAt } from "./huntRoad";
import { HUNT, Hunter, touches } from "./hunter";
import { NIGHTS } from "./nights";
import { Scares } from "./scares";
import { HUNTER } from "./hunterBody";
import { YellowCar } from "./YellowCar";

/** Seconds to read what to do. */
const READ = 6;
/** The lamps behind the player begin to go out after this many seconds, at this many m/s. */
const DARK_AFTER = 5, DARK_PACE = 45;
/** Seconds that the headlights fail, and how far a knock turns the picture, in radians. */
const DIP = 0.18, JOLT = 0.022;

/** Slow and uneven, and never more than two dips in a second: fast flashes can make people ill. */
class Flicker {
  private next = 1;
  private dip = 0;
  step(dt: number, dread: number, still: boolean) {
    if (dread < 0.2) return 1;
    const steady = 1 - 0.45 * dread;
    if (still) return steady;
    this.next -= dt;
    this.dip -= dt;
    if (this.next <= 0) {
      this.dip = 0.08 + Math.random() * 0.14 * dread;
      this.next = 0.55 + Math.random() * 2.2 * (1.1 - dread);
    }
    return this.dip > 0 ? steady * 0.12 : steady;
  }
}

const own = new Vector3(), speed = new Vector3(), ahead = new Vector3(), turn = new Quaternion();

/** Runs the hunt: puts the car on the road, moves the Yellow Car and says when it is over. */
export function HuntDirector() {
  const active = useHuntStore(state => state.view !== "off"), still = useReducedMotion();
  const road = useRef<ReturnType<typeof huntRoad> | null>(null), lamps = useRef<DarkLamps | null>(null);
  const run = useRef({ wait: 0, resetId: 0, pressed: false, tapped: false, blackouts: 0, knocks: 0, breaths: 0, rest: 0, dip: 0, blocked: false, jolt: 1, dark: 0, flicker: new Flicker(), scares: null as Scares | null });

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("perf")) (window as unknown as { __HUNT__?: unknown }).__HUNT__ = { hunt, startHunt, leaveHunt, store: useHuntStore };
  }, []);
  useEffect(() => {
    if (!active) return;
    return () => { lamps.current?.restore(); lamps.current = null; };
  }, [active]);

  useEffect(() => {
    // A quick tap can begin and end between two frames.
    const tap = (event: KeyboardEvent) => { if (event.code === "KeyF" && !event.repeat && !useGameStore.getState().paused) run.current.tapped = true; };
    window.addEventListener("keydown", tap);
    return () => window.removeEventListener("keydown", tap);
  }, []);

  // Before physics (-3).
  useFrame(() => {
    const { view, night, saves } = useHuntStore.getState();
    if (view === "off") return;
    if (!canHunt()) return leaveHunt();
    if (view !== "starting" || !localCar.ready || !carBody.current) return;
    const game = useGameStore.getState();
    // Another start chosen in the menu would begin a new run there.
    game.keepRun();
    game.setPaused(false);
    lamps.current?.restore();
    hunt.hunter = new Hunter(road.current ??= huntRoad(), Math.random, NIGHTS[night]);
    run.current = { wait: READ, resetId: useGameStore.getState().resetId, pressed: true, tapped: false, blackouts: 0, knocks: 0, breaths: 0, rest: 0, dip: 0, blocked: false, jolt: 1, dark: HUNT.from - 400, flicker: new Flicker(), scares: new Scares(road.current, Math.random, NIGHTS[night], saves.gentle) };
    placeCar(HUNT.from, 0, 1, true);
    startHold.on = true;
    useHuntStore.setState({ view: "ready" });
    notifyCameraReset();
  }, -3.2);

  // After physics, before the camera.
  useFrame((_, seconds) => {
    const { view, flashes, danger } = useHuntStore.getState(), { hunter } = hunt, now = run.current, dt = Math.min(seconds, 0.1);
    if ((view !== "ready" && view !== "running") || !hunter || useGameStore.getState().paused) return;
    // Another car, or a new start.
    if (useGameStore.getState().resetId !== now.resetId) return leaveHunt();
    const body = carBody.current, { state } = localCar;
    if (!body || localCar.held || state.routeDistance === null) return;
    if (view === "ready") {
      // They load on their own, and may come later than the start.
      if (!lamps.current && streetLamps.current) lamps.current = new DarkLamps(streetLamps.current);
      const { x, z } = body.translation();
      if (!hunt.mounted || !worldGround.ready(x, z)) return;
      now.wait -= dt;
      if (now.wait > 0) return;
      startHold.on = false;
      return useHuntStore.setState({ view: "running" });
    }

    own.fromArray(state.position);
    const at = state.routeDistance, { tangent } = drivingFrame(Math.min(at, HUNT.to), 1), me = { at, aside: asideAt(at, own), speed: speed.fromArray(state.velocity).dot(tangent), facing: ahead.set(0, 0, 1).applyQuaternion(turn.fromArray(state.rotation)).dot(tangent) };
    hunt.seconds += dt;
    hunt.left = Math.max(0, HUNT.to - at);
    if (at >= HUNT.to && at < HUNT.to + 1500) return endHunt("escaped");
    hunter.step(dt, me);

    const pressed = drivingInput.highBeam || drivingInput.controllerHighBeam;
    if (((pressed && !now.pressed) || now.tapped) && flashes > 0 && hunter.flash(me)) {
      hunt.pushed++;
      useHuntStore.setState({ flashes: flashes - 1 });
    }
    now.pressed = pressed;
    now.tapped = false;

    const scares = now.scares!;
    scares.step(dt, me, hunter);
    hunt.phantom = scares.phantom;
    hunt.hush = scares.hush;
    hunt.silent = scares.silent;
    hunt.dread = hunter.dread(me);
    // The heart beats when it is near or about to come, and faster the nearer it is.
    const fear = Math.max(hunt.dread, hunt.hush ? 0.32 : 0);
    now.rest -= dt;
    if (fear >= 0.3 && now.rest <= 0) {
      now.rest = 1.05 - 0.6 * fear;
      hunt.beat = fear;
      hunt.beats++;
    }
    hunt.gloom = Math.min(1, 0.55 + 0.35 * (1 - hunt.left / (HUNT.to - HUNT.from)) + 0.25 * Math.max(hunt.dread, hunt.hush ? 0.6 : 0));
    const lamp = now.flicker.step(dt, hunt.dread, still);
    // The headlights fail for a moment, and then the lane is empty.
    now.dip -= dt;
    if (now.blocked && !hunt.phantom && !hunter.shown) now.dip = DIP;
    now.blocked = hunt.phantom?.phase === "block";
    hunt.lamp = (scares.dark || now.dip > 0) && !still ? 0 : lamp;
    if (scares.blackouts !== now.blackouts) {
      now.blackouts = scares.blackouts;
      now.dark = Math.max(now.dark, scares.darkTo);
      hunt.lampsOut += lamps.current?.reach(now.dark) ?? 0;
      hunt.blackouts++;
    }
    hunt.knocks += scares.knocks - now.knocks;
    now.jolt += dt;
    if (scares.knocks !== now.knocks) now.jolt = 0;
    hunt.breaths += scares.breaths - now.breaths;
    now.knocks = scares.knocks;
    now.breaths = scares.breaths;
    const hint = hunter.phase === "lunge" ? (hunter.committed ? "dodge" : "wait") : hunter.lit(me) && (hunter.way < 0 || hunter.braking) ? "front" : null;
    if (hint !== danger) useHuntStore.setState({ danger: hint });
    if (hunt.seconds > DARK_AFTER) {
      // When it is near, those ahead go out too.
      now.dark = Math.max(now.dark, Math.min(now.dark + DARK_PACE * dt, at + (hunt.dread > 0.6 ? 70 : -45)));
      hunt.lampsOut += lamps.current?.reach(now.dark) ?? 0;
    }

    if (!hunter.shown) return;
    const { point, rotation } = standAt(hunter.at, hunter.aside, hunter.way, HUNTER.spec.cgHeight);
    own.sub(point).applyQuaternion(turn.copy(rotation).invert());
    if (touches(own.x, own.y, own.z, ahead.dot(speed.set(0, 0, 1).applyQuaternion(rotation)))) endHunt("caught");
  }, -2.45);

  // After the camera (-2 to -0.9), which sets its own turn again in every frame.
  useFrame(({ camera }) => {
    const { jolt } = run.current;
    if (still || jolt > 0.8 || useHuntStore.getState().view !== "running" || useGameStore.getState().paused) return;
    const strength = JOLT * Math.exp(-6 * jolt);
    camera.rotateZ(strength * Math.sin(38 * jolt));
    camera.rotateX(0.6 * strength * Math.sin(47 * jolt));
  }, -0.6);

  return active ? <LoadBoundary files={HUNTER.files.low} retry={4000}><Suspense fallback={null}><YellowCar /></Suspense></LoadBoundary> : null;
}
