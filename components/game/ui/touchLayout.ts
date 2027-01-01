import type { CSSProperties } from "react";
import type { Box } from "./padUnder.ts";

/** The buttons and displays on a touch screen that a player may move. Pause is not one of them, so that it can always be found. */
export const CONTROLS = ["left", "right", "highBeam", "horn", "handbrake", "brake", "throttle", "shiftDown", "shiftUp", "lookBack", "camera", "radio", "pack", "map", "dial"] as const;
export type Control = (typeof CONTROLS)[number];

export const CONTROL_NAMES: Record<Control, string> = {
  left: "Steer left", right: "Steer right", highBeam: "Lights", horn: "Horn", handbrake: "Handbrake", brake: "Brake", throttle: "Gas",
  shiftDown: "Shift down", shiftUp: "Shift up", lookBack: "Look back", camera: "Camera", radio: "Radio", pack: "Pack", map: "Map", dial: "Speedometer",
};

/** The middle of a button as a part of the screen, and how many times its usual size it is. */
export type Place = { x: number; y: number; size: number };
/** Controls that came later. A layout saved before has no place for them, and they then stand in their usual one. */
const LATER = ["pack", "camera"] as const;
type Later = (typeof LATER)[number];
const isLater = (id: Control) => (LATER as readonly Control[]).includes(id);
export type Layout = Record<Exclude<Control, Later>, Place> & Partial<Record<Later, Place>>;
/** Without a layout everything stands in its usual place, which the style sheet knows. */
export type TouchLayout = { layout: Layout | null; opacity: number };
export const USUAL: TouchLayout = { layout: null, opacity: 1 };

type Range = { min: number; max: number; step: number };
export const SIZE: Range = { min: 0.8, max: 1.6, step: 0.1 };
export const OPACITY: Range = { min: 0.4, max: 1, step: 0.1 };

const within = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const turn = (value: number, by: 1 | -1, { min, max, step }: Range) => within(Math.round((value + by * step) * 100) / 100, min, max);

type Extent = { width: number; height: number };
/** The nearest place at which the whole button, `usual` large at size 1, is on the screen. */
export function inside({ x, y, size }: Place, usual: Extent, screen: Extent): Place {
  const half = { x: usual.width * size / 2 / screen.width, y: usual.height * size / 2 / screen.height };
  return { x: within(x, half.x, 1 - half.x), y: within(y, half.y, 1 - half.y), size };
}

/** What this button lies over or under, if anything. A few pixels do not matter. */
export function covered<Name extends string>(name: Name, boxes: Partial<Record<Name, Box>>): Name | null {
  const own = boxes[name];
  if (!own) return null;
  return (Object.keys(boxes) as Name[]).find(other => {
    const box = boxes[other]!;
    return other !== name && Math.min(own.right, box.right) - Math.max(own.left, box.left) > 4 && Math.min(own.bottom, box.bottom) - Math.max(own.top, box.top) > 4;
  }) ?? null;
}

/** What was saved, or the usual places when any of it is missing or broken. */
export function readTouchLayout(saved: unknown): TouchLayout {
  const { layout, opacity } = (saved && typeof saved === "object" ? saved : {}) as { layout?: Partial<Record<Control, Partial<Place>>> | null; opacity?: unknown };
  const known = CONTROLS.filter(id => [layout?.[id]?.x, layout?.[id]?.y, layout?.[id]?.size].every(Number.isFinite));
  return {
    layout: CONTROLS.every(id => isLater(id) || known.includes(id)) ? Object.fromEntries(known.map(id => {
      const { x, y, size } = layout![id] as Place;
      return [id, { x: within(x, 0, 1), y: within(y, 0, 1), size: within(size, SIZE.min, SIZE.max) }];
    })) as Layout : null,
    opacity: typeof opacity === "number" && opacity >= OPACITY.min && opacity <= OPACITY.max ? opacity : 1,
  };
}

/** The style that puts a button in the player's place. */
export function placeOf(id: Control, { layout, opacity }: TouchLayout): CSSProperties | undefined {
  const seen = opacity < 1 ? { opacity } : undefined, place = layout?.[id];
  if (!place) return seen;
  return { ...seen, position: "absolute", left: `${place.x * 100}%`, top: `${place.y * 100}%`, right: "auto", bottom: "auto", translate: "-50% -50%", scale: place.size };
}
