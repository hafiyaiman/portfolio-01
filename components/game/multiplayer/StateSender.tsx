"use client";

import { useState } from "react";
import { useFrame } from "@react-three/fiber";
import { frameStats } from "../graphics/frameStats";
import { PHYSICS_DT } from "../physics/driftMath";
import { localStatus, sendState, serverClock, showIfNew } from "./connection";
import { localCar, SendClock } from "./localCar";
import { useRoomStore } from "./useRoomStore";
import { useChaseStore } from "../chase/useChaseStore";
import { useGameStore } from "../stores/useGameStore";

/** Sends this car. Apart from RemoteCars, so a model that fails to load does not hide this player. */
export function StateSender() {
  const [clock] = useState(() => new SendClock());
  useFrame(() => {
    const { status, slot, players } = useRoomStore.getState();
    // Alone in a room, packets would only use up the server's free allowance.
    const { view: chase, dismissed } = useChaseStore.getState();
    const pursuing = chase?.phase === "countdown" || chase?.phase === "running";
    if (status !== "joined" || (!players.length && !pursuing) || !localCar.ready || !serverClock.ready) return;
    const participant = chase?.drivers.find(driver => driver.slot === slot && driver.outcome !== "left");
    if (participant && ((pursuing && participant.outcome !== "driving") ||
      (chase?.phase === "finished" && dismissed !== chase.id && (!chase.captureFinished || participant.outcome !== "driving")))) return;
    if (chase?.staging && participant && (localCar.held || useGameStore.getState().loading)) return;
    if (localStatus() !== "driving") return showIfNew();
    const { state } = localCar;
    state.status = "driving";
    if (!clock.due(frameStats.now, state)) return;
    // The drawn car is one physics step behind the frame.
    state.time = (serverClock.now(frameStats.now) - PHYSICS_DT * 1000 + 2 ** 32) % 2 ** 32;
    sendState(state);
    // After CarController has read the car (-2.5).
  }, -2.4);
  return null;
}
