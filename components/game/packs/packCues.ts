import { since } from "../multiplayer/serverClock.ts";
import type { PackId, PackView } from "./packMessages.ts";
import { PACK } from "./packRules.ts";

export const PACK_SOUNDS = ["lid", "umbrella", "whoosh", "splash", "mist", "chatter", "roll", "thump", "blocked", "bump"] as const;
/** One thing that this driver hears and feels, each 0 to 1. */
export type Cue = { sound: (typeof PACK_SOUNDS)[number]; loud: number; felt: number };
export type Senses = { view: PackView | null; own: number | null; /** Packs that this driver has opened. */ opened: number; /** Hits between this car and others, and how hard the last one was, 0 to 1. */ bumps: number; hard: number };

/** What is older than this, in ms, is not played any more. */
const FRESH = 700;
/** Softer than this, two cars only touch. */
const TOUCH = 0.1;

const cue = (sound: Cue["sound"], loud = 1, felt = 0): Cue => ({ sound, loud, felt });
const SENT: Partial<Record<PackId, Cue>> = { kabus: cue("mist", 0.5), monyet: cue("chatter", 0.5), durian: cue("roll", 0.6) };
const HIT: Partial<Record<PackId, Cue>> = { teh: cue("splash", 1, 0.7), kabus: cue("mist", 1, 0.6), durian: cue("thump", 1, 1) };

/** Everything in a view that this driver hears, each with a name and its moment. */
function* told({ shields, effects, spills, flights, news }: PackView, own: number): Generator<[name: string, at: number, cue: Cue | undefined]> {
  for (const { grid, until } of shields) if (grid === own) yield [`shield ${until}`, until - PACK.payung, cue("umbrella")];
  for (const { grid, what, from } of effects) if (grid === own && what === "turbo") yield [`turbo ${from}`, from, cue("whoosh")];
  for (const { id, by, from } of spills) if (by === own) yield [`spill ${id}`, from, cue("splash", 0.5)];
  for (const { id, pack, by, used } of flights) if (by === own) yield [`flight ${id}`, used, SENT[pack]];
  for (const { id, at, what, pack, by, to } of news) {
    if (to === own && what === "hit") yield [`news ${id}`, at, HIT[pack]];
    else if (to === own && what === "blocked") yield [`news ${id}`, at, cue("blocked", 1, 0.5)];
    else if (to === own && what === "stole") yield [`news ${id}`, at, cue("chatter", 1, 0.5)];
    // The monkey is back with a pack.
    else if (by === own && (what === "stole" || (what === "gone" && pack === "turbo"))) yield [`news ${id}`, at, cue("lid", 0.8)];
  }
}

/** Finds what is new for this driver. Who listens keeps one of these, and asks it in every frame. */
export class PackCues {
  private race: number | null = null;
  private seen = new Set<string>();
  private opened = 0;
  private bumps = 0;

  next({ view, own, opened, bumps, hard }: Senses, now: number): Cue[] {
    // What was there before the first look is over.
    const first = !view || own === null || view.race !== this.race, cues: Cue[] = [];
    if (first) {
      this.race = view && own !== null ? view.race : null;
      this.seen.clear();
    } else {
      if (opened !== this.opened) cues.push(cue("lid"));
      if (bumps !== this.bumps && hard > TOUCH) cues.push(cue("bump", 0.3 + 0.7 * hard, 0.3 + 0.5 * hard));
    }
    this.opened = opened;
    this.bumps = bumps;
    if (view && own !== null) for (const [name, at, one] of told(view, own)) {
      if (this.seen.has(name)) continue;
      this.seen.add(name);
      if (one && !first && since(now, at) < FRESH) cues.push(one);
    }
    return cues;
  }
}
