export type Box = { left: number; top: number; right: number; bottom: number };

/** How far beside a pad a thumb may land and still press it, in CSS pixels. */
export const PAD_REACH = 22;

const away = (box: Box, x: number, y: number) =>
  Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));

/**
 * The pad under a finger, or -1. A finger keeps the pad it `holds` until it slides onto another one,
 * so a thumb that drifts off the edge in a long bend does not let go.
 */
export function padUnder(boxes: readonly Box[], x: number, y: number, holds = -1): number {
  let nearest = -1, distance = Infinity;
  boxes.forEach((box, index) => {
    const gap = away(box, x, y);
    if (gap < distance) { nearest = index; distance = gap; }
  });
  if (distance === 0) return nearest;
  return holds >= 0 ? holds : distance <= PAD_REACH ? nearest : -1;
}
