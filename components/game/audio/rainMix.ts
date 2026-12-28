const limit = (value: number) => Math.min(1, Math.max(0, value));

/** Levels of the sounds of rain, and the pitch in Hz above which nothing is heard.
 * `speed` is in km/h, and `roof` is 0 in the open and 1 in a tunnel. */
export function rainMix({ rain, wet, speed, roof }: { rain: number; wet: number; speed: number; roof: number }) {
  const falling = limit(rain), water = limit(wet), under = limit(roof), fast = limit((speed - 12) / 100);
  return {
    // Drops on the car, more of them the faster it drives into them.
    patter: 0.34 * falling ** 0.6 * (1 + 0.3 * fast) * (1 - 0.85 * under),
    // The forest and the road all round.
    roar: 0.5 * falling ** 1.2 * (1 - 0.5 * under),
    tyres: 0.4 * water * fast ** 0.8 * (1 - under),
    cutoff: 13_000 * (620 / 13_000) ** under,
  };
}

/** Thunder that comes `far` seconds after its flash. */
export function thunderMix(far: number, storm: number, roof: number) {
  return { loud: 4.2 * limit(storm) / (1 + 0.32 * far) * (1 - 0.7 * limit(roof)), cutoff: 150 + 1900 * Math.exp(-0.3 * far), seconds: 2.6 + 0.45 * far };
}
