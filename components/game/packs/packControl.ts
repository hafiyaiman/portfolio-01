import { net, sendRace, serverClock } from "../multiplayer/connection.ts";
import { since } from "../multiplayer/serverClock.ts";
import { elapsed } from "../race/raceControl.ts";
import { activeRun } from "../race/raceRun.ts";
import { inPackRace, isRacing, isSolo, useRaceStore } from "../race/useRaceStore.ts";
import type { EffectId, PackRequest } from "./packMessages.ts";
import { PackGame, READY, type Seen } from "./packRules.ts";
import { PACK_ROWS } from "./packRows.ts";
import { ownPacks, receivePacks } from "./usePackStore.ts";

/** A pack is touched when the middle of the car passes this near to its own. */
const TOUCH = 1.3;
/** Farther between two frames the car did not drive. */
const JUMP = 30;
/** A claim without an answer is forgotten after this. */
const ANSWER_MS = 1000;

/** The clock of the packs: the server's, or the race's own when driven alone, which stands still in the menu. */
export function packNow(): number {
  const { race } = useRaceStore.getState();
  return race && isSolo(race) ? Math.max(0, elapsed()) : serverClock.now(net.now());
}

/** The referee of a race driven alone. */
let practice: { race: number; game: PackGame } | null = null;

/** Call each frame. Alone, the page itself tells what happens. */
export function practise(place: Seen) {
  const { race } = useRaceStore.getState();
  if (!race || !isSolo(race) || race.kind !== "pack" || !isRacing()) return;
  const now = packNow(), begins = practice?.race !== race.id;
  if (begins) practice = { race: race.id, game: new PackGame(race.id, [0], { practice: true, only: READY }) };
  const { game } = practice!, over = game.tick(now), passed = game.see(0, place, now);
  if (begins || over || passed) receivePacks(game.view());
}

function ask(request: PackRequest) {
  const { race } = useRaceStore.getState();
  if (!race) return;
  if (!isSolo(race)) return sendRace(request);
  if (practice?.race !== race.id) return;
  const { game } = practice, now = packNow();
  if (request.t === "race-pack-claim" ? game.claim(0, request.row, request.box, now) : request.t === "race-pack-use" && game.use(0, now)) receivePacks(game.view());
}

/** Packs this player has touched, which open at once: "row box" to the moment. */
const opened = new Map<string, number>();
export const openedAt = (row: number, box: number) => opened.get(`${row} ${box}`) ?? null;

let last: { race: number; metres: number; across: number } | null = null, claimedAt: number | null = null;

/** Call each frame with the place of this player's car: metres after the line, and metres to the left of the middle of the road. */
export function followPacks(metres: number, across: number, now: number) {
  const { race, own } = useRaceStore.getState(), before = last, view = ownPacks();
  last = race && { race: race.id, metres, across };
  if (!race || own === null || !view || !isRacing() || race.phase !== "racing" || before?.race !== race.id) {
    claimedAt = null;
    return;
  }
  const driven = metres - before.metres;
  if (driven <= 0 || driven > JUMP) return;
  const row = PACK_ROWS.findIndex(place => before.metres < place.metres && place.metres <= metres);
  if (row < 0 || view.held[own] || (claimedAt !== null && since(now, claimedAt) < ANSWER_MS)) return;
  const there = before.across + (across - before.across) * (PACK_ROWS[row].metres - before.metres) / driven;
  const box = PACK_ROWS[row].across.findIndex(place => Math.abs(place - there) <= TOUCH);
  if (box < 0 || view.taken.some(taken => taken.row === row && taken.box === box && since(taken.back, now) > 0)) return;
  claimedAt = now;
  opened.set(`${row} ${box}`, now);
  ask({ t: "race-pack-claim", id: race.id, row, box });
}

/** The pack button. */
export function spendPack() {
  const { race, own } = useRaceStore.getState();
  if (!race || own === null || !inPackRace() || !ownPacks()?.held[own]) return;
  ask({ t: "race-pack-use", id: race.id });
}

/** Whether a car has an open Payung. */
export const shielded = (grid: number, now: number) => !!ownPacks()?.shields.some(shield => shield.grid === grid && since(now, shield.until) < 0);
/** The same for the player in a seat of the room. */
export function slotShielded(slot: number, now: number): boolean {
  const racer = useRaceStore.getState().race?.racers.find(one => one.slot === slot);
  return !!racer && shielded(racer.grid, now);
}

export type OwnEffect = { /** Share of its time that is left. */ turbo: number; slide: boolean; /** Share of its time that is left. */ mist: number; /** Share of its time that has passed. Null when the car does not spin. */ spin: number | null };
const NOTHING: OwnEffect = { turbo: 0, slide: false, mist: 0, spin: null };

/** What works on this player's car at a moment. What is over does nothing, however late the news of it came. */
export function ownEffect(now: number): OwnEffect {
  const view = ownPacks(), { own } = useRaceStore.getState();
  if (!view?.effects.length || own === null) return NOTHING;
  const passed = (what: EffectId) => {
    const effect = view.effects.find(one => one.grid === own && one.what === what && since(now, one.from) >= 0 && since(now, one.until) < 0);
    return effect ? since(now, effect.from) / since(effect.until, effect.from) : null;
  };
  const left = (what: EffectId) => { const share = passed(what); return share === null ? 0 : 1 - share; };
  return { turbo: left("turbo"), slide: passed("slide") !== null, mist: left("mist"), spin: passed("spin") };
}

const BEHIND = { from: 400, full: 1000, most: 0.04 };
/** More speed for who is far behind the first, as a share. */
export const tailwind = (behind: number) => BEHIND.most * Math.min(1, Math.max(0, behind - BEHIND.from) / (BEHIND.full - BEHIND.from));

/** The tailwind of this player now. */
export function ownTailwind(): number {
  const { race } = useRaceStore.getState(), run = activeRun.current;
  return run && race?.kind === "pack" && race.phase === "racing" && isRacing() ? tailwind(race.racers[0].progress - run.farthest) : 0;
}
