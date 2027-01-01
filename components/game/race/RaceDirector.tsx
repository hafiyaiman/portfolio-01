"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { localCar } from "../multiplayer/localCar";
import { carBody, carPlace } from "../physics/carBody";
import { gridPlace, placeCar } from "../physics/placeCar";
import { grantWish, useStage } from "../ui/stage";
import { startHold } from "../physics/startHold";
import { notifyCameraReset, useGameStore } from "../stores/useGameStore";
import { worldGround } from "../world/ground";
import { useRaceChoice } from "./raceChoice";
import * as control from "./raceControl";
import { activeRun, RaceRun } from "./raceRun";
import { nextStep } from "./raceSteps";
import { isRoute } from "../multiplayer/raceRoutes";
import { localStatus } from "../multiplayer/connection";
import { followHits, followPacks, packNow, practise } from "../packs/packControl";
import { packPlace } from "../packs/packPlace";
import { usePackStore } from "../packs/usePackStore";
import { chooseRoute, drivesLevelled, isSolo, ownRacer, useRaceStore } from "./useRaceStore";

function letGo() {
  startHold.on = false;
  activeRun.current = null;
}

/** Puts this car on the start line, says when it may go, and reports how far it is. */
export function RaceDirector() {
  const placed = useRef<{ race: number; car: typeof carBody.current } | null>(null);

  useEffect(() => {
    const probe = new URLSearchParams(window.location.search).has("perf");
    if (probe) (window as unknown as { __RACE__?: unknown }).__RACE__ = { ...control, activeRun, startHold, store: useRaceStore, packs: usePackStore, car: localCar };
    return letGo;
  }, []);

  // Another car, standing where the first one was. `place` below puts it on the grid.
  useEffect(() => useRaceStore.subscribe((now, before) => {
    if (drivesLevelled(now) !== drivesLevelled(before)) useGameStore.getState().rebuildCar(carPlace.read());
  }), []);

  // Before physics (-3).
  useFrame(() => {
    if (useStage.getState().wish && localCar.ready && !localCar.held && carBody.current) {
      const { x, z } = carBody.current.translation();
      if (worldGround.ready(x, z)) grantWish();
    }
    const state = useRaceStore.getState(), { race } = state;
    if (!race) {
      if (activeRun.current) letGo();
      return;
    }
    const me = ownRacer(state), elapsed = control.elapsed(), car = carBody.current;
    const step = nextStep({
      phase: race.phase, outcome: me?.outcome ?? null, elapsed, carReady: localCar.ready && !!car,
      // A car that was built again has to be put there again.
      placed: placed.current?.race === race.id && placed.current.car === car && !!activeRun.current,
    });
    if (step === "free") return letGo();
    if (step === "wait") return;
    if (step === "place") {
      const { distance, direction, aside } = gridPlace(race.route, me!.grid), run = placed.current?.race === race.id && elapsed >= 0 ? activeRun.current : null;
      // Another start chosen in the menu would begin a new run there.
      useGameStore.getState().keepRun();
      useGameStore.getState().setPaused(false);
      if (run) placeCar(run.place.distance, 0, direction, true);
      else {
        placeCar(distance, 0, direction, true, aside);
        activeRun.current = new RaceRun(race.kind, race.route, undefined, race.road);
        // The Race screen and the leaderboard open on the race last driven.
        useRaceChoice.setState({ kind: race.kind });
        if (isRoute(race.route)) chooseRoute(race.route);
      }
      placed.current = { race: race.id, car };
      startHold.on = elapsed < 0;
      return notifyCameraReset();
    }
    startHold.on = step === "hold";
    if (step === "hold" && isSolo(race)) {
      const { x, z } = car!.translation();
      if (worldGround.ready(x, z) && !localCar.held) control.armSolo();
    }
    const run = activeRun.current!;
    // Not in the menu: turning through the modes there drives with none of them.
    if (localStatus() === "driving") run.noteMode(useGameStore.getState().assistLevel);
    control.report(run);
    if (race.kind !== "pack") return;
    const { routeDistance, teleport } = localCar.state, { x, y, z } = car!.translation(), now = packNow();
    practise({ metres: routeDistance, driving: localStatus() === "driving", teleport, position: [x, y, z] });
    const place = routeDistance === null || localCar.held ? null : packPlace(routeDistance, { x, z }, run.farthest);
    if (!place) return;
    followPacks(place.metres, place.across, now);
    followHits({ x, z }, place.across, now);
  }, -3.2);
  return null;
}
