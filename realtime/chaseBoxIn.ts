import type { Box } from "../components/game/packs/contactBox.ts";

/** A clear way forward or back means the runner can still get out. */
export function boxIn<T extends { box: Box }>(own: Box, patrol: T[]) {
  let front: T | undefined, rear: T | undefined;
  let frontGap = Infinity, rearGap = Infinity;
  for (const unit of patrol) {
    const { box } = unit;
    if (Math.abs(box.y - own.y) > 1.6) continue;
    const dx = box.x - own.x, dz = box.z - own.z;
    const along = dx * own.ax + dz * own.az, lateral = dx * own.az - dz * own.ax;
    const lengthwise = Math.abs(box.ax * own.ax + box.az * own.az);
    const sidewise = Math.abs(box.ax * own.az - box.az * own.ax);
    if (Math.abs(along) < 2.5 || Math.abs(lateral) > own.wide * 0.7 + box.wide * lengthwise + box.long * sidewise) continue;
    const gap = Math.abs(along) - own.long - box.long * lengthwise - box.wide * sidewise;
    if (gap > 2.2) continue;
    if (along > 0 && gap < frontGap) { front = unit; frontGap = gap; }
    if (along < 0 && gap < rearGap) { rear = unit; rearGap = gap; }
  }
  return front && rear ? [front, rear] as const : null;
}
