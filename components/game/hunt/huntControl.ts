import { create } from "zustand";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { clearDrivingInput } from "../physics/useDrivingInput.ts";
import { startHold } from "../physics/startHold.ts";
import { closeResult, leaveRace } from "../race/raceControl.ts";
import { canStart, useRaceStore } from "../race/useRaceStore.ts";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore.ts";
import { useWeatherStore } from "../weather/useWeatherStore.ts";
import { FLASHES, HUNT, type Hunter } from "./hunter.ts";
import { furthest, isOpen, readHunt, withCaught, withEscape, writeHunt, type HuntSaves } from "./huntSaves.ts";
import type { Night } from "./nights.ts";
import type { Phantom } from "./scares.ts";

/** Alone only.
 * "starting": the car is not on its place yet. "ready": it stands there and reads what to do. */
export type HuntView = "off" | "starting" | "ready" | "running" | "caught" | "escaped";

const kept = readHunt();

export const useHuntStore = create<{
  view: HuntView;
  flashes: number;
  /** What the player has to know now: it comes from behind and still follows ("wait"), it holds its line ("dodge"), or it is in the headlights ("front"). */
  danger: "wait" | "dodge" | "front" | null;
  /** The one that is played, or was played last. */
  night: Night;
  /** What counts, also when the browser keeps nothing. */
  saves: HuntSaves;
  /** The last escape was the fastest of its night with that car. */
  newBest: boolean;
  /** The night that the last escape has opened. */
  opened: Night | null;
  /** It never caught the player so near to the resort in this night. */
  closest: boolean;
  /** The last escape was the first one of its night, with any car. */
  firstTime: boolean;
}>(() => ({ view: "off", flashes: FLASHES, danger: null, night: furthest(kept), saves: kept, newBest: false, opened: null, closest: false, firstTime: false }));

/** What changes every frame. Read by the lights, the sound and the screen. */
export const hunt = {
  hunter: null as Hunter | null,
  /** Its model is loaded and in the scene. Only YellowCar.tsx sets it, because it stays there when a hunt starts again. */
  mounted: false,
  /** 0 is safe, 1 is right here. */
  dread: 0,
  /** What only looks like it, and the quiet before the real one comes. */
  phantom: null as Phantom | null,
  hush: false,
  /** The engine of the player falls silent for a scare. */
  silent: false,
  /** How far the night has closed in, 0 to 1. */
  gloom: 0,
  /** Counted for their sounds, and the jolt of a knock. */
  blackouts: 0,
  knocks: 0,
  breaths: 0,
  /** Heartbeats, for the sound and the controller, and how strong the last one was, 0 to 1. */
  beats: 0,
  beat: 0,
  /** Share of the player's headlights that is left. */
  lamp: 1,
  seconds: 0,
  /** Metres to the resort. */
  left: 0,
  /** Counts street lamps that went out and flashes that worked, for their sounds. */
  lampsOut: 0,
  pushed: 0,
  /** performance.now() when it was over. */
  endedAt: 0,
};

/** The last flash often comes just too late, and on a controller that button also answers the result. */
export const answersHunt = () => performance.now() - hunt.endedAt > (useHuntStore.getState().view === "caught" ? 1800 : 1200);

const CALM = { dread: 0, phantom: null, hush: false, silent: false, gloom: 0 };

export const isHunting = () => useHuntStore.getState().view !== "off";
/** The hunt has the road to itself, and a room or a race has other rules. */
export const canHunt = () => !inRoom(useRoomStore.getState().status) && canStart();

/** From Home, and once more after it is over. Without a night, the same one again. The director puts the car there. */
export function startHunt(night: Night = useHuntStore.getState().night): boolean {
  if (!isOpen(useHuntStore.getState().saves, night) || !canHunt()) return false;
  closeResult();
  if (useRaceStore.getState().race) leaveRace();
  clearDrivingInput();
  startHold.on = false;
  Object.assign(hunt, { ...CALM, hunter: null, lamp: 1, seconds: 0, left: HUNT.to - HUNT.from });
  useWeatherStore.setState({ forced: { time: "night", choice: "cloudy" } });
  useHuntStore.setState({ view: "starting", flashes: FLASHES, danger: null, night, newBest: false, opened: null, closest: false, firstTime: false });
  return true;
}

/** The night that has just opened, else the same one. */
export const goAgain = () => {
  const { opened, night } = useHuntStore.getState();
  return startHunt(opened ?? night);
};

/** Everything as it was before. The car stays where it is. */
export function leaveHunt() {
  if (!isHunting()) return;
  startHold.on = false;
  Object.assign(hunt, { ...CALM, hunter: null, lamp: 1 });
  useWeatherStore.setState({ forced: null });
  useHuntStore.setState({ view: "off", danger: null });
}

export function endHunt(view: "caught" | "escaped") {
  const { saves, night } = useHuntStore.getState(), { car } = useGarageStore.getState().build;
  const news = view === "escaped"
    ? { ...withEscape(saves, night, car, hunt.seconds), closest: false, firstTime: !saves.escaped.includes(night) }
    : { ...withCaught(saves, night, hunt.left), newBest: false, opened: null, firstTime: false };
  startHold.on = view === "caught";
  Object.assign(hunt, { ...CALM, endedAt: performance.now(), dread: view === "caught" ? 1 : 0, lamp: view === "caught" ? 0 : 1 });
  if (view === "escaped") hunt.hunter = null;
  useHuntStore.setState({ view, danger: null, ...news });
  writeHunt(news.saves);
}

/** Fewer scares, from the next start on. */
export function setGentle(on: boolean) {
  const saves = { ...useHuntStore.getState().saves, gentle: on };
  useHuntStore.setState({ saves });
  writeHunt(saves);
}
