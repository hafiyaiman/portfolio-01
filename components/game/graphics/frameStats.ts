/** Counts frames drawn while driving. The FPS counter reads the difference over time.
 * `now` is when the current frame began, on the clock of performance.now(). */
export const frameStats = { rendered: 0, now: 0 };
