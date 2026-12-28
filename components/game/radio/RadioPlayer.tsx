"use client";

import { useEffect } from "react";
import { useAudioStore } from "../audio/useAudioStore";
import { isHunting, useHuntStore } from "../hunt/huntControl";
import { stationOf } from "./stations";
import { createTuner } from "./tuner";
import { closeDial, loudness, useRadioStore } from "./useRadioStore";

const TAPS = ["pointerup", "click"] as const;

/** Plays the chosen station while the player is in the car, also in the pause menu. Silent and hidden pages download nothing. */
export function RadioPlayer() {
  useEffect(() => {
    const tuner = createTuner({
      audio: new Audio(),
      tell: signal => useRadioStore.setState({ signal }),
      after: (ms, run) => { const timer = setTimeout(run, ms); return () => clearTimeout(timer); },
    });
    const update = () => {
      const { station, volume } = useRadioStore.getState(), game = useAudioStore.getState();
      // The radio falls silent in a hunt.
      const loud = isHunting() ? 0 : loudness(volume, game);
      tuner.volume(loud);
      tuner.tune(document.hidden || loud === 0 ? null : stationOf(station)?.stream ?? null);
    };
    const unsubscribeRadio = useRadioStore.subscribe((state, old) => { if (state.station !== old.station || state.volume !== old.volume) update(); });
    const unsubscribeGame = useAudioStore.subscribe(update);
    const unsubscribeHunt = useHuntStore.subscribe((state, old) => { if ((state.view === "off") !== (old.view === "off")) update(); });
    const tap = () => tuner.press(true), key = () => tuner.press();
    // A tap is heard after the button has chosen its station. Keys come first here, because the menu keeps them.
    for (const type of TAPS) window.addEventListener(type, tap);
    window.addEventListener("keydown", key, { capture: true });
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      unsubscribeRadio();
      unsubscribeGame();
      unsubscribeHunt();
      for (const type of TAPS) window.removeEventListener(type, tap);
      window.removeEventListener("keydown", key, { capture: true });
      document.removeEventListener("visibilitychange", update);
      tuner.tune(null);
      closeDial();
    };
  }, []);
  return null;
}
