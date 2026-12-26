export type Direction = "up" | "down" | "left" | "right";
type Box = { left: number; right: number; top: number; bottom: number };

/** Index of the box an arrow key leads to, or -1. Boxes straight ahead come before those off to the side. */
export function nearest(from: Box, boxes: readonly Box[], direction: Direction): number {
  const upright = direction === "up" || direction === "down", forward = direction === "down" || direction === "right";
  const [start, end, side, far] = upright ? ["top", "bottom", "left", "right"] as const : ["left", "right", "top", "bottom"] as const;
  let best = -1, least = Infinity;
  boxes.forEach((box, index) => {
    const along = forward ? box[start] - from[end] : from[start] - box[end];
    // Neighbours may overlap by a border.
    if (along < -4) return;
    const aside = Math.max(0, box[side] - from[far], from[side] - box[far]);
    const cost = Math.max(0, along) + aside * 3 + Math.abs(box[side] - from[side]) * 0.01;
    if (cost < least) { best = index; least = cost; }
  });
  return best;
}
