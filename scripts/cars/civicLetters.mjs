// The Spoon Sports letters on the windows of the Civic. They lie in a part of the livery that no panel uses.
/** left, top, width, height in 1400ths of the livery. */
export const LETTERS = { banner: [690, 5, 320, 42], left: [690, 51, 156, 60], right: [852, 51, 156, 60], rear: [690, 115, 250, 42] };
/** The window each is on, and where a point of it lies on the letters, from 0 to 1. Metres: x to the right, y ahead, z up. */
export const WINDOWS = {
  windscreen: ['banner', ([x, , z]) => [(0.56 - x) / 1.12, (0.575 - z) / 0.09]],
  windscreen_r: ['rear', ([x, y]) => [(x + 0.3) / 0.6, (-1.6 - y) / 0.09]],
  window_lr: ['left', ([, y, z]) => [(-0.45 - y) / 0.48, (0.496 - z) / 0.188]],
  window_rr: ['right', ([, y, z]) => [(y + 0.93) / 0.48, (0.496 - z) / 0.188]],
};
