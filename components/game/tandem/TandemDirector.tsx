"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { nearestRoute } from "../environment/route";
import { roofSurface } from "../environment/roofStrip";
import { ContactSparks } from "../effects/ContactSparks";
import { SkidMarks } from "../effects/SkidMarks";
import { TireSmoke } from "../effects/TireSmoke";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { frameStats } from "../graphics/frameStats";
import { remotes, serverClock } from "../multiplayer/connection";
import { localCar } from "../multiplayer/localCar";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { carBody } from "../physics/carBody";
import { placeCar } from "../physics/placeCar";
import { startHold } from "../physics/startHold";
import type { Vehicle } from "../physics/vehicle";
import { canStart } from "../race/useRaceStore";
import { notifyCameraReset, useGameStore } from "../stores/useGameStore";
import { worldGround } from "../world/ground";
import { followPartner, liftPartner, partnerWheels, stateOf } from "./partnerCar";
import * as control from "./tandemControl";
import { gridSpot } from "./tandemLine";

const { tandem, useTandemStore } = control;
/** Milliseconds to read the points of the first run, and after which a run with a friend ends whatever is missing. */
const BETWEEN = 4500, LONGEST = 66_000;

/** Puts the cars into their boxes, says when a run begins and ends, and moves the computer's car. */
export function TandemDirector() {
  const active = useTandemStore(({ view }) => view !== "off" && view !== "asking" && view !== "invited");
  const placed = useRef({ run: 0, car: null as typeof carBody.current, soft: 0, starts: 0, softAt: 0 });
  const [partner] = useState(partnerWheels);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("perf")) (window as unknown as { __TANDEM__?: unknown }).__TANDEM__ = { ...control, carBody };
    return () => { if (control.inTandem()) control.leaveTandem(); };
  }, []);

  // Before physics (-3).
  useFrame(() => {
    const state = useTandemStore.getState(), { view, role } = state, now = placed.current;
    if (view === "off") return;
    const room = useRoomStore.getState(), friend = state.partner?.kind === "friend" ? state.partner : null;
    if (friend && !room.players.some(({ slot }) => slot === friend.slot)) return control.drop(room.status === "joined" ? `${friend.name} has left the room.` : "The connection was lost.");
    if (!friend && room.status !== "solo" || !canStart()) return control.leaveTandem();
    if (!control.inTandem()) return;
    const game = useGameStore.getState(), car = carBody.current;

    if (view === "starting") {
      // The car may still be exchanged for one that drifts.
      if (!car || !localCar.ready || !carOf(useGarageStore.getState().build).drifts) return;
      if (now.car !== car || now.run !== state.run || tandem.since !== now.starts) {
        const { x, z } = gridSpot(role), y = roofSurface(x, z);
        // Another start chosen in the menu would begin a new run there.
        game.keepRun();
        game.setPaused(false);
        placeCar(nearestRoute(new Vector3(x, y, z)).distance, 0, 1, true, 0, gridSpot(role));
        placed.current = { run: state.run, car, soft: useGameStore.getState().softResetId, starts: tandem.since, softAt: now.softAt + 1 };
        startHold.on = true;
        return notifyCameraReset();
      }
      const { x, z } = car.translation(), at = gridSpot(role);
      if (Math.hypot(x - at.x, z - at.z) < 3 && worldGround.ready(x, z) && !localCar.held) control.atStart();
      return;
    }

    // Another car or a new drive.
    if (car && now.car !== car) return control.leaveTandem();
    if (game.softResetId !== now.soft) {
      now.soft = game.softResetId;
      // Alone nobody waits, so the run begins again at once. A friend drives on, and so does this car.
      if (!friend && control.onRun()) return control.restartRun();
    }
    const gone = control.sinceGo();
    if (view === "ready") {
      if (gone === null) return;
      startHold.on = gone < 0;
      if (gone >= 0) useTandemStore.setState({ view: "running" });
    } else if (view === "running") {
      if (tandem.judge?.done || friend && gone !== null && gone > LONGEST) control.endRun();
    } else if (view === "between" && control.shownFor() > BETWEEN && !game.paused) control.changeOver();
  }, -3.2);

  // After physics (-3), before the partner is drawn (-2.6).
  useFrame(() => {
    const { partner: other, role } = useTandemStore.getState();
    if (!other || !control.inTandem()) return;
    const remote = remotes.get(other.slot);
    if (!remote) return;
    if (other.kind === "computer") {
      const { driver } = tandem, { x, z, yaw } = gridSpot(role === "chase" ? "lead" : "chase");
      const car = driver ?? { x, z, yaw, vx: 0, vz: 0, speed: 0, angle: 0, turning: 0, along: 0, across: 0 };
      remote.track.push(stateOf(car, other.slot, serverClock.now(frameStats.now), placed.current.softAt));
    }
  }, -2.7);
  // Once it is drawn, its wheels smoke.
  useFrame(() => {
    const { partner: other } = useTandemStore.getState(), remote = other && remotes.get(other.slot);
    if (remote?.track.latest && remote.drawn && control.inTandem()) followPartner(partner, remote.pose, remote.track.latest);
    else liftPartner(partner);
  }, -2.55);

  return active ? <>
    <TireSmoke vehicle={partner as unknown as Vehicle} />
    <SkidMarks vehicle={partner as unknown as Vehicle} />
    <ContactSparks />
  </> : null;
}
