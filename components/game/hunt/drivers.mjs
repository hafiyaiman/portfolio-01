import { FLASHES, HUNT, touches } from './hunter.ts';
import { huntRoad } from './huntRoad.ts';

/** `skill`: slowest extra reaction in seconds. `early`: share of the runs that dodge as soon as it lunges. */
export const DRIVERS = {
  expert: { grip: 5, fastest: 27, skill: 0.3 }, good: { grip: 5, fastest: 27, skill: 0.8 }, new: { grip: 4, fastest: 22, skill: 1.4, early: 0.5 },
  slow: { grip: 2.5, fastest: 18, skill: 1 }, fast: { grip: 8, fastest: 38, skill: 0.8 }, asleep: { grip: 5, fastest: 27, still: true },
};
export const numbers = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const road = huntRoad();
const roads = new Map(), DT = 1 / 60, clamp = (value, most) => Math.max(-most, Math.min(most, value));

/** One run. `newHunter(chance)` makes the car, `onStep(dt, me, hunter)` sees every step. */
export function play(name, seed, newHunter, onStep) {
  const { grip, fastest, skill = 1, early = 0, still = false } = DRIVERS[name];
  if (!roads.has(name)) roads.set(name, huntRoad(grip, fastest));
  const { pace } = roads.get(name), hunter = newHunter(numbers(seed * 77 + 5)), chance = numbers(seed * 31 + 9);
  const me = { at: HUNT.from, aside: 0, speed: 0, facing: 1 };
  let seen = '', wake = 1e9, goal = null, flashSeen = '', flashAt = 1e9, flashes = FLASHES, t = 0;
  while (me.at < HUNT.to && t < 300) {
    t += DT;
    me.speed += Math.max(-7 * DT, Math.min(4.5 * DT, pace(me.at) - me.speed));
    me.at += me.speed * DT;
    const ahead = hunter.at - me.at;
    if (!still && hunter.shown) {
      const near = hunter.way < 0 ? ahead > 0 && ahead < 62 : hunter.phase === 'past' ? hunter.braking && ahead < 20 && ahead > 0
        : (hunter.committed && ahead < 0) || (hunter.phase === 'lunge' && ahead < 0 && seed % 100 < 100 * early);
      const event = `${hunter.phase}${hunter.jumps}${hunter.committed}${Math.floor(t / 12)}`;
      if (near && event !== seen) { seen = event; wake = t + 0.25 + chance() * skill; goal = null; }
      if (t > wake) {
        goal ??= hunter.aside < -1.7 ? 0 : -3.4;
        me.aside += clamp(goal - me.aside, 2.6 * DT);
      }
    }
    hunter.step(DT, me);
    if (!still && flashes && hunter.lit(me) && (hunter.way < 0 || hunter.braking) && Math.abs(hunter.aside - me.aside) < 2.2) {
      const event = `${hunter.phase}${hunter.jumps}`;
      if (event !== flashSeen) { flashSeen = event; flashAt = t + 0.35 + chance() * skill * 1.5; }
      if (t > flashAt && hunter.flash(me)) { flashes--; flashAt = 1e9; }
    }
    onStep?.(DT, me, hunter);
    if (hunter.shown && touches(hunter.aside - me.aside, 0, hunter.at - me.at)) return { won: false, seconds: t, at: me.at, aside: me.aside };
  }
  return { won: me.at >= HUNT.to, seconds: t, at: me.at, aside: me.aside };
}

export const winRate = (name, newHunter, runs = 300) => Array.from({ length: runs }, (_, i) => play(name, i + 1, newHunter)).filter(({ won }) => won).length / runs;
