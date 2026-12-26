"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { localCar } from "../multiplayer/localCar";
import { START_METRES } from "../multiplayer/raceMessages";
import { carBody } from "../physics/carBody";
import { gridPlace, placeCar } from "../physics/placeCar";
import { startHold } from "../physics/startHold";
import { notifyCameraReset, useGameStore } from "../stores/useGameStore";
import { worldGround } from "../world/ground";
import * as control from "./raceControl";
import { activeRun, RaceRun } from "./raceRun";
import { nextStep } from "./raceSteps";
import { isSolo, ownRacer, useRaceStore } from "./useRaceStore";

function letGo() {
  startHold.on = false;
  activeRun.current = null;
}

/** Puts this car on the start line, says when it may go, and reports how far it is. */
export function RaceDirector() {
  const placed = useRef<{ race: number; car: typeof carBody.current } | null>(null);

  useEffect(() => {
    const probe = new URLSearchParams(window.location.search).has("perf");
    if (probe) (window as unknown as { __RACE__?: unknown }).__RACE__ = { ...control, activeRun, startHold, store: useRaceStore };
    return letGo;
  }, []);

  // Before physics (-3).
  useFrame(() => {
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
      const { distance, aside } = gridPlace(me!.grid), run = placed.current?.race === race.id && elapsed >= 0 ? activeRun.current : null;
      // Another start chosen in the menu would begin a new run there.
      useGameStore.getState().keepRun();
      useGameStore.getState().setPaused(false);
      if (run) placeCar(run.farthest, 0, 1, true);
      else {
        placeCar(distance, 0, 1, true, aside);
        activeRun.current = new RaceRun(race.kind, START_METRES);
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
    control.report(activeRun.current!);
  }, -3.2);
  return null;
}
