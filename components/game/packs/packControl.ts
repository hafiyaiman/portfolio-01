import { mistShare } from "../graphics/thickMist.ts";
import { nearestLoopPoint, roadSurfaceHeightAt } from "../environment/track.ts";
import { routeFrame } from "../environment/route.ts";
import { FINISH_METRES, LAP_START, placeOf } from "../multiplayer/raceRoutes.ts";
import { net, sendRace, serverClock } from "../multiplayer/connection.ts";
import { since } from "../multiplayer/serverClock.ts";
import { elapsed } from "../race/raceControl.ts";
import { activeRun } from "../race/raceRun.ts";
import { inPackRace, isRacing, isSolo, useRaceStore } from "../race/useRaceStore.ts";
import type { EffectId, PackRequest } from "./packMessages.ts";
import { PACK, PackGame, type Seen } from "./packRules.ts";
import { DUMMY, Dummy } from "./dummy.ts";
import { spotOf } from "./loopPlace.ts";
import { packPlace } from "./packPlace.ts";
import { LEAPS, type RoadPlace } from "./pathOf.ts";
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

/** The referee of a race driven alone, and the straw dummy that is there to be hit. */
let practice: { race: number; game: PackGame; dummy: Dummy } | null = null;

/** Call each frame. Alone, the page itself tells what happens. */
export function practise(place: Seen) {
  const { race } = useRaceStore.getState();
  if (!race || !isSolo(race) || race.kind !== "pack" || !isRacing()) return;
  const now = packNow(), begins = practice?.race !== race.id;
  if (begins) {
    const game = new PackGame(race.id, [0, DUMMY], { practice: true });
    practice = { race: race.id, game, dummy: new Dummy(game.farthest(0), now) };
    game.give(DUMMY, "turbo", now);
  }
  const { game, dummy } = practice!, over = game.tick(now), passed = game.see(0, place, now);
  const [x, , z] = place.position, exact = place.metres === null ? null : packPlace(place.metres, { x, z }, game.farthest(0));
  if (exact) dummy.follow(LAP_START + exact.metres, spinning(DUMMY, now), now);
  const { point } = spotOf(dummy.place), followed = game.see(DUMMY, { metres: placeOf("loop", dummy.progress), driving: true, teleport: 0, position: [point.x, roadSurfaceHeightAt(point.x, point.z), point.z] }, now);
  const found = dummy.finds(game.holds(DUMMY), now) && game.give(DUMMY, "turbo", now);
  // It has no game of its own that tells whether the durian met it.
  const rolling = game.rolling(DUMMY, now), met = rolling !== null && game.durian(DUMMY, rolling, true, now);
  if (begins || over || passed || followed || found || met) receivePacks(game.view());
}

export type DummyPose = RoadPlace & { progress: number; /** Share of its spin that has passed, or null. */ spin: number | null };
/** Where the dummy is, for as long as a practice lap lasts. */
export function dummyPose(): DummyPose | null {
  const { race } = useRaceStore.getState();
  if (!race || practice?.race !== race.id || !inPackRace()) return null;
  const { place, progress } = practice.dummy, now = packNow();
  const spin = ownPacks()?.effects.find(one => one.grid === DUMMY && one.what === "spin" && since(now, one.from) >= 0 && since(now, one.until) < 0);
  return { ...place, progress, spin: spin ? since(now, spin.from) / since(spin.until, spin.from) : null };
}

/** Whether the referee can hear this page. In a room the clock is not known at once after coming back. */
const heard = () => isSolo(useRaceStore.getState().race!) || serverClock.ready;

function ask(request: PackRequest) {
  const { race } = useRaceStore.getState();
  if (!race) return;
  if (!isSolo(race)) return sendRace(request);
  if (practice?.race !== race.id) return;
  const { game } = practice, now = packNow();
  if (game.hear(0, request, now)) receivePacks(game.view());
}

/** Packs this player has touched, which open at once: "row box" to the moment. */
const opened = new Map<string, number>();
/** How many this player has opened, for the sound of the lid. */
export const openings = { count: 0 };
export const openedAt = (row: number, box: number) => opened.get(`${row} ${box}`) ?? null;

let last: { race: number; metres: number; across: number } | null = null, claimedAt: number | null = null;

/** Call each frame with the place of this player's car: metres after the line, and metres to the left of the middle of the road. */
export function followPacks(metres: number, across: number, now: number) {
  const { race, own } = useRaceStore.getState(), before = last, view = ownPacks();
  last = race && { race: race.id, metres, across };
  if (!race || own === null || !view || !isRacing() || race.phase !== "racing" || before?.race !== race.id || !heard()) {
    claimedAt = null;
    return;
  }
  const driven = metres - before.metres;
  if (driven <= 0 || driven > JUMP) return;
  const row = PACK_ROWS.findIndex(place => before.metres < place.metres && place.metres <= metres);
  if (row < 0 || view.held[own] || view.flights.some(({ pack, by }) => pack === "monyet" && by === own) || (claimedAt !== null && since(now, claimedAt) < ANSWER_MS)) return;
  const there = before.across + (across - before.across) * (PACK_ROWS[row].metres - before.metres) / driven;
  const box = PACK_ROWS[row].across.findIndex(place => Math.abs(place - there) <= TOUCH);
  if (box < 0 || view.taken.some(taken => taken.row === row && taken.box === box && since(taken.back, now) > 0)) return;
  claimedAt = now;
  opened.set(`${row} ${box}`, now);
  openings.count++;
  ask({ t: "race-pack-claim", id: race.id, row, box });
}

/** The middle of the car this near to the middle of a spill has a wheel in it. */
const WHEEL = PACK.spillWide / 2 + 0.5;
type Spot = { x: number; z: number };
/** Metres from a point to the way between two places. */
function beside({ x, z }: Spot, from: Spot, to: Spot) {
  const dx = to.x - from.x, dz = to.z - from.z, long = dx * dx + dz * dz;
  const share = long && Math.min(1, Math.max(0, ((x - from.x) * dx + (z - from.z) * dz) / long));
  return Math.hypot(from.x + dx * share - x, from.z + dz * share - z);
}
/** Metres from the middle of the loop to a place on it, measured as for a car. */
function acrossLoop(x: number, z: number) {
  const { point, right } = routeFrame(FINISH_METRES + nearestLoopPoint(x, z).distance);
  return (x - point.x) * right.x + (z - point.z) * right.z;
}

let seen: { race: number; x: number; z: number } | null = null, rolled = "";
/** Spills under the car that were told. */
const under = new Set<number>();

/** Call each frame with the place of this player's car, and its metres from the middle of the road. Only this game knows exactly where the car is, so it tells of spills and of the durian. */
export function followHits({ x, z }: Spot, across: number, now: number) {
  const { race, own } = useRaceStore.getState(), before = seen, view = ownPacks();
  seen = race && { race: race.id, x, z };
  if (!race || own === null || !view || !isRacing() || race.phase !== "racing" || before?.race !== race.id || !heard()) return under.clear();
  const from = Math.hypot(x - before.x, z - before.z) > JUMP ? { x, z } : before;
  const wet = view.spills.filter(spill => beside({ x: spill.at[0], z: spill.at[2] }, from, { x, z }) <= WHEEL && since(now, spill.until) < 0 && since(now, spill.from) >= (spill.by === own ? PACK.spillOwn : 0));
  for (const id of under) if (!wet.some(spill => spill.id === id)) under.delete(id);
  for (const { id } of wet) if (!under.has(id)) {
    under.add(id);
    ask({ t: "race-pack-touch", id: race.id, spill: id });
  }
  const flight = view.flights.find(one => one.pack === "durian" && one.to === own), key = flight ? `${race.id} ${flight.id} ${flight.lands}` : "";
  if (!flight?.mark || flight.lands === null || since(now, flight.lands) < 0 || rolled === key) return;
  rolled = key;
  ask({ t: "race-pack-durian", id: race.id, flight: flight.id, hit: Math.abs(across - acrossLoop(flight.mark[0], flight.mark[2])) <= PACK.durianReach });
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

/** Whether something stands on the roof of the player in a seat: an open Payung, or a monkey that jumps on it. */
export function slotTopped(slot: number, now: number): boolean {
  const racer = useRaceStore.getState().race?.racers.find(one => one.slot === slot);
  return !!racer && (shielded(racer.grid, now) || !!ownPacks()?.flights.some(({ pack, to, lands }) => pack === "monyet" && to === racer.grid && lands !== null && since(lands, now) < LEAPS));
}

/** Whether a racer's car spins. */
export const spinning = (grid: number, now: number) => !!ownPacks()?.effects.some(one => one.grid === grid && one.what === "spin" && since(now, one.from) >= 0 && since(now, one.until) < 0);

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

/** How thick the mist round this player's car is, 0 to 1. */
export function ownMist(now: number): number {
  const { own } = useRaceStore.getState(), mist = own === null ? undefined : ownPacks()?.effects.find(({ grid, what }) => grid === own && what === "mist");
  return mist ? mistShare(since(now, mist.from), since(mist.until, now)) : 0;
}

const BEHIND = { from: 400, full: 1000, most: 0.04 };
/** More speed for who is far behind the first, as a share. */
export const tailwind = (behind: number) => BEHIND.most * Math.min(1, Math.max(0, behind - BEHIND.from) / (BEHIND.full - BEHIND.from));

/** The tailwind of this player now. */
export function ownTailwind(): number {
  const { race } = useRaceStore.getState(), run = activeRun.current;
  return run && race?.kind === "pack" && race.phase === "racing" && isRacing() ? tailwind(race.racers[0].progress - run.farthest) : 0;
}
