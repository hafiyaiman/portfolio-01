import { BILLBOARD_PLACES } from "./billboardPlaces.mjs";

/** `posts` stands on legs with lamps in front, `screen` shines by itself, `gantry` spans the way up. */
export type BillboardKind = "posts" | "screen" | "gantry";
export type BillboardPlan = {
  /** Metres from Genting Sempah, and across the road: more than 0 on the left of a driver going up. */
  at: number; across: number;
  /** It faces drivers this many metres before it, going up or, with `down`, going down the climb. */
  look: number; down?: boolean;
  width: number; posters: readonly string[]; kind?: BillboardKind;
  /** Its pictures hang side by side instead of one above the other. */
  row?: boolean;
  /** Metres it stands higher than it has to. */
  raise?: number;
};
/** Where a foot stands, from the middle of the lower edge: to its right as a reader sees it, up, and towards the reader. */
export type Foot = readonly [x: number, y: number, z: number];
/** The middle of the lower edge of the pictures, the way it is turned, and its feet. */
export type BillboardPlace = { x: number; y: number; z: number; turn: number; feet: readonly Foot[] };

/** Every poster is 16 to 9. */
export const POSTER = 9 / 16;
/** Metres of frame around the pictures and between two of them. */
export const FRAME = 0.16;
export const posterHeight = (width: number) => width * POSTER;
type Pictures = Pick<BillboardPlan, "width" | "posters" | "row">;
export const pictureWidth = ({ width, posters, row }: Pictures) => row ? (width - (posters.length - 1) * FRAME) / posters.length : width;
export const billboardHeight = (plan: Pictures) => { const one = posterHeight(pictureWidth(plan)), n = plan.row ? 1 : plan.posters.length; return n * one + (n - 1) * FRAME; };

/**
 * The 16 billboards that drivers going up pass between Genting Sempah and the top, in the order of two films of the road from early 2026,
 * then the 17 that drivers going down pass, from the top, in the order of two films from the second half of 2026. The posters there come round again.
 * The bends are those of the films; the exact places are where the ground leaves room and the road shows them longest.
 * After a change run scripts/build-billboards.mjs, then the two forest scripts.
 */
export const BILLBOARDS: readonly BillboardPlan[] = [
  { at: 905, across: 15.6, look: 60, width: 5.4, posters: ["dah-sampai", "lima-minit"] },
  { at: 1035, across: 17.6, look: 65, width: 9.6, posters: ["signal"] },
  // Two after the toll, far enough apart that neither hides the other.
  { at: 3192, across: 20.1, look: 65, width: 8.4, posters: ["touch-gone"] },
  { at: 3216, across: 20.1, look: 65, width: 8.4, posters: ["gaji"] },
  // The films show three at one sharp bend, for either way. That is too much to read, so each way keeps one there and has two along the empty road near it.
  { at: 4200, across: -17.6, look: 60, width: 9, posters: ["makan-dulu"] },
  { at: 5079, across: 17.6, look: 65, width: 9, posters: ["teh-tarik"] },
  { at: 5860, across: 17.6, look: 60, width: 9, posters: ["diet-esok"] },
  { at: 6118, across: -20.4, look: 60, width: 9.6, posters: ["kabus-tebal"], kind: "screen" },
  { at: 6290, across: 20.1, look: 65, width: 9, posters: ["bunyi-apa"] },
  { at: 6395, across: 17.1, look: 65, width: 9, posters: ["manual"] },
  // Between the two ways.
  { at: 9648, across: -3.5, look: 60, width: 4.2, posters: ["durian", "gunting"] },
  { at: 10550, across: 5.2, look: 60, width: 9, posters: ["patah-hati"], kind: "gantry" },
  { at: 10810, across: 18.6, look: 60, width: 10.7, posters: ["treadmill"] },
  { at: 11025, across: -22.6, look: 60, width: 10.7, posters: ["hotel-bajet"] },
  { at: 15550, across: -13, look: 60, width: 10.7, posters: ["sejuk"] },
  { at: 16130, across: 14.5, look: 60, width: 10.7, posters: ["parking"] },

  // The way down. At the hairpin below Chin Swee, still on the one-way loop.
  { at: 21586, across: -13, look: 60, width: 7, posters: ["sejuk"] },
  { at: 12716, across: 15.6, look: 60, width: 6, posters: ["manual", "bunyi-apa"], down: true },
  { at: 10790, across: 17.1, look: 60, width: 10.7, posters: ["hotel-bajet"], down: true },
  { at: 10432, across: -19.7, look: 60, width: 9, posters: ["patah-hati"], down: true },
  { at: 9632, across: 21.6, look: 60, width: 6, posters: ["makan-dulu", "diet-esok"], down: true },
  // Gohtong Jaya: three pictures in one frame, a board, the screen at the junction, and the one that is bare in the films.
  { at: 6868, across: -18.6, look: 60, width: 14, posters: ["durian", "gunting", "teh-tarik"], row: true, down: true },
  { at: 6828, across: -20.1, look: 60, width: 9.6, posters: ["parking"], down: true },
  { at: 6358, across: 17.1, look: 60, width: 10.7, posters: ["signal"], kind: "screen", down: true },
  { at: 6318, across: -31.2, look: 60, width: 9.6, posters: ["treadmill"], down: true },
  { at: 5590, across: -17.6, look: 60, width: 9, posters: ["gaji"], down: true },
  { at: 5048, across: 15.6, look: 60, width: 9, posters: ["touch-gone"], down: true },
  { at: 4500, across: -17.6, look: 60, width: 9, posters: ["kabus-tebal"], down: true },
  // Two before the toll, two at the last hairpin, and a wide one at Genting Sempah.
  { at: 3340, across: 23.1, look: 60, width: 8.4, posters: ["durian"], down: true },
  { at: 3304, across: 20.1, look: 60, width: 8.4, posters: ["hotel-bajet"], down: true },
  { at: 188, across: 17.1, look: 60, width: 9, posters: ["treadmill"], down: true },
  { at: 176, across: 17.1, look: 60, width: 9, posters: ["signal"], down: true },
  { at: 20, across: -16, look: 60, width: 13, posters: ["dah-sampai", "lima-minit"], row: true, down: true },
];

/** Where each of them stands, in the same order. */
export const billboardPlaces = BILLBOARD_PLACES as readonly BillboardPlace[];

/** A place on a billboard in the world, from metres to the reader's right, up, and towards the reader. */
export function onBillboard({ x, y, z, turn }: BillboardPlace, right: number, up: number, front: number) {
  const c = Math.cos(turn), s = Math.sin(turn);
  return { x: x + c * right + s * front, y: y + up, z: z - s * right + c * front };
}
