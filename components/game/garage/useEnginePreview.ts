"use client";

import { useEffect, useRef, useState } from "react";
import { useAudioStore } from "../audio/useAudioStore";
import { VehicleSound } from "../audio/VehicleSound";
import { initialTelemetry } from "../stores/useGameStore";
import type { Car } from "./cars";

export function useEnginePreview(car: Car) {
  const [notice, setNotice] = useState("");
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), [car]);

  const rev = () => {
    stop.current?.();
    const { muted, volume, engine } = useAudioStore.getState();
    if (muted || !volume || !engine) {
      setNotice("Turn up engine audio in Settings to hear the preview.");
      return;
    }
    setNotice("");
    let context: AudioContext | undefined;
    let sound: VehicleSound | undefined;
    let frame = 0;
    const clean = () => {
      if (stop.current !== clean) return;
      stop.current = null;
      cancelAnimationFrame(frame);
      sound?.dispose();
      void context?.close().catch(() => {});
    };
    stop.current = clean;
    const failed = () => {
      if (stop.current !== clean) return;
      clean();
      setNotice("Engine audio is unavailable.");
    };
    try {
      const audio = context = new AudioContext();
      const preview = sound = new VehicleSound(audio);
      const { redline, cylinders } = car.engine;
      void audio.resume().then(() => {
        if (stop.current !== clean) return;
        const started = audio.currentTime;
        const tick = () => {
          const elapsed = audio.currentTime - started;
          if (elapsed >= 2.15 || document.hidden) return clean();
          const climbing = elapsed < 0.95;
          const revs = climbing ? elapsed / 0.95 : Math.max(0, 1 - (elapsed - 0.95) / 0.95);
          const settings = useAudioStore.getState();
          preview.setEngine(settings.engine);
          preview.update({
            ...initialTelemetry, gear: 0, resetId: 0, softResetId: 0, paused: false,
            rpm: 950 + (redline - 950) * revs,
            throttle: climbing ? 0.9 : 0,
            boost: climbing && !car.quiet ? revs * 0.75 : 0,
          }, settings.volume, settings.muted, car.quiet, !car.drifts, cylinders);
          frame = requestAnimationFrame(tick);
        };
        tick();
      }).catch(failed);
    } catch {
      failed();
    }
  };
  return { rev, notice };
}
