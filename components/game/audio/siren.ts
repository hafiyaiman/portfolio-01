/** The siren of older Malaysian police cars in Hz: one long wail, over and over. Its pitches and times were measured on a recording of one; the sound itself is made here. */
const LOW = 698, HIGH = 1225, UP = 2.48, DOWN = 2.22;
/** Seconds in which the rise covers most of its way, like a capacitor that fills. */
const FILL = 0.37;
export const SIREN_ROUND = UP + DOWN;

export function sirenPitch(seconds: number): number {
  const at = seconds % SIREN_ROUND;
  // It leaps up and lingers at the top, then sinks evenly to the ear.
  if (at < UP) return LOW + (HIGH - LOW) * (1 - Math.exp(-at / FILL)) / (1 - Math.exp(-UP / FILL));
  return HIGH * (LOW / HIGH) ** ((at - UP) / DOWN);
}
