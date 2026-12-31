/** What it takes to go through a divider: speed before the hit and speed lost in one step in m/s, and metres of drop behind it. */
export const BREAK = { speed: 120 / 3.6, lost: 20 / 3.6, drop: 3 };

export type Hit = { speed: number; lost: number; drop: number; solid: boolean };

/** Whether a hit breaks the divider. `solid` ones never do. */
export const breaks = ({ speed, lost, drop, solid }: Hit) => !solid && drop >= BREAK.drop && hardHit(speed, lost);

/** The part of it that costs nothing to look at in every step. */
export const hardHit = (speed: number, lost: number) => speed >= BREAK.speed && lost >= BREAK.lost;

/** The car needs this many metres sideways to be clear of the divider. */
const CLEAR = 3;
/** Shortest and longest opening ahead of the hit, and how much opens behind it, in metres. */
const AHEAD = { least: 3, most: 18 }, BEHIND = 3;

/** How far the divider opens before and behind the hit. The car also moves along the road while it goes out, so a flatter hit tears more of it away. */
export const opening = (along: number, out: number) => ({ behind: BEHIND, ahead: Math.min(AHEAD.most, Math.max(AHEAD.least, (CLEAR * along) / Math.max(1, out) + 2)) });
