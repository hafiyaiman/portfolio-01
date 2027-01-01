"use client";

import { useEffect } from "react";
import { useGameStore } from "../stores/useGameStore";
import { carOf } from "../garage/cars";
import { policeBuild } from "../chase/chaseCars";
import { useChaseStore } from "../chase/useChaseStore";
import { useGarageStore } from "../garage/useGarageStore";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { hunt } from "../hunt/huntControl";
import { HuntSound } from "../hunt/HuntSound";
import { inPackRace } from "../race/useRaceStore";
import { packNow } from "../packs/packControl";
import { PackCues } from "../packs/packCues";
import { ownWarning, senses } from "../packs/packSenses";
import { PackSound } from "../packs/PackSound";
import { AwasSound } from "../awas/AwasSound";
import { BreakSound } from "../breakaway/BreakSound";
import { preloadEmoteCues } from "./EmoteSound";
import { useAudioStore } from "./useAudioStore";
import { RaceSound } from "./RaceSound";
import { RoomSound } from "./RoomSound";
import { TandemSound } from "../tandem/TandemSound";
import { VehicleSound } from "./VehicleSound";
import { WeatherSound } from "./WeatherSound";

/** Seconds of sound that a phone keeps ready. With the shortest wait, a busy moment leaves a gap that is heard as a crackle. */
const PHONE_LATENCY = 0.1;

export function GameAudio() {
  useEffect(() => {
    let sound: VehicleSound | undefined;
    let room: RoomSound | undefined;
    let race: RaceSound | undefined;
    let packs: PackSound | undefined;
    const cues = new PackCues();
    let hunted: HuntSound | undefined;
    let doors: TandemSound | undefined;
    let broken: BreakSound | undefined;
    let shutter: AwasSound | undefined;
    let weather: WeatherSound | undefined;
    let frame = 0;
    let disposed = false;
    useAudioStore.setState({ status: "locked" });

    const update = () => {
      const settings = useAudioStore.getState();
      const { view: chase, dismissed } = useChaseStore.getState(), slot = useRoomStore.getState().slot;
      const police = chase?.phase !== "lobby" && chase?.id !== dismissed && chase?.drivers.some(driver => driver.slot === slot && driver.role === "police" && driver.outcome !== "left");
      const { id, quiet, drifts, engine } = carOf(police ? policeBuild : useGarageStore.getState().build);
      sound?.update({ ...useGameStore.getState(), paused: useGameStore.getState().paused || document.hidden }, settings.volume, settings.muted, quiet, !drifts, engine.cylinders);
      // The own car drops away when the Yellow Car is near or about to come.
      sound?.setEngine(settings.engine * (1 - Math.max(0.7 * hunt.dread, hunt.hush || hunt.silent ? 0.88 : 0)));
      sound?.setTires(settings.tires * (hunt.hush || hunt.silent ? 0.2 : 1));
      room?.update(id, settings.friends, sound?.tireLoop);
      race?.update();
      const now = packNow(), waits = useGameStore.getState().paused || document.hidden, news = cues.next(senses(), now);
      packs?.hear(waits ? [] : news, waits || !inPackRace() ? null : ownWarning(now), now);
      doors?.update(useGameStore.getState().paused || document.hidden);
      broken?.update(useGameStore.getState().paused || document.hidden);
      shutter?.update(useGameStore.getState().paused || document.hidden);
      hunted?.update(useGameStore.getState().paused || document.hidden);
      weather?.update(useGameStore.getState().speed, settings.weather);
    };
    const tick = () => { update(); frame = requestAnimationFrame(tick); };
    const unlock = () => {
      if (disposed) return;
      let context: AudioContext | undefined;
      try {
        if (!sound) {
          context = new AudioContext({ latencyHint: window.matchMedia("(pointer: coarse)").matches ? PHONE_LATENCY : "interactive" });
          sound = new VehicleSound(context);
          room = new RoomSound(context, sound.output);
          if (useRoomStore.getState().emotes) void preloadEmoteCues(context);
          race = new RaceSound(context, sound.output);
          packs = new PackSound(context, sound.output);
          doors = new TandemSound(context, sound.output);
          broken = new BreakSound(context, sound.output);
          shutter = new AwasSound(context, sound.output);
          hunted = new HuntSound(context, sound.output);
          weather = new WeatherSound(context, sound.output);
          sound.context.onstatechange = () => {
            if (!disposed && sound) useAudioStore.setState({ status: sound.context.state === "running" ? "ready" : "locked" });
          };
          frame = requestAnimationFrame(tick);
        }
        // resume must be called synchronously within the user's gesture. It may never answer
        // on an iPhone, so every gesture asks again.
        void sound.context.resume().then(() => {
          if (!disposed) { useAudioStore.setState({ status: "ready" }); update(); }
        }).catch(() => {
          if (!disposed) useAudioStore.setState({ status: "locked" });
        });
      } catch {
        if (context) void context.close().catch(() => {});
        useAudioStore.setState({ status: "unavailable" });
      }
    };
    const pointer = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-driving-game]") && !event.target.closest("[data-audio-controls]")) unlock();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.repeat || event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyH", "Enter"].includes(event.code)) unlock();
    };
    const visibility = () => {
      if (document.hidden) {
        update();
        if (sound?.context.state === "running") void sound.context.suspend().catch(() => {});
      }
    };
    // The sound button is also keyboard-accessible; click is a trusted activation gesture.
    window.addEventListener("genting-enable-audio", unlock);
    window.addEventListener("pointerdown", pointer);
    window.addEventListener("keydown", keyboard);
    document.addEventListener("visibilitychange", visibility);
    const unsubscribeGame = useGameStore.subscribe((state, previous) => {
      if (
        state.paused !== previous.paused ||
        state.resetId !== previous.resetId ||
        state.softResetId !== previous.softResetId
      ) update();
    });
    const unsubscribeAudio = useAudioStore.subscribe((state, previous) => {
      if (state.muted !== previous.muted || state.volume !== previous.volume) update();
    });
    const unsubscribeRoom = useRoomStore.subscribe(({ carEmotes, slot, emotes }, previous) => {
      if (sound && emotes && !previous.emotes) void preloadEmoteCues(sound.context);
      if (!room || carEmotes === previous.carEmotes || document.hidden || useGameStore.getState().paused) return;
      const { muted, volume, friends } = useAudioStore.getState();
      if (muted || volume === 0) return;
      for (const [sender, emote] of Object.entries(carEmotes)) {
        const from = Number(sender);
        if (emote && emote !== previous.carEmotes[from]) room.emote(emote.id, from, slot, friends);
      }
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("genting-enable-audio", unlock);
      window.removeEventListener("pointerdown", pointer);
      window.removeEventListener("keydown", keyboard);
      document.removeEventListener("visibilitychange", visibility);
      unsubscribeGame();
      unsubscribeAudio();
      unsubscribeRoom();
      if (sound) { sound.context.onstatechange = null; sound.dispose(); }
    };
  }, []);
  return null;
}
