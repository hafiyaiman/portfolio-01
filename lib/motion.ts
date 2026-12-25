import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/** Must match the `stage` variant in app/globals.css. */
export const STAGE = `(min-width: 1024px) and (min-height: 640px) and ${MOTION_OK}`;

/** Scale that lets `shape`, grown from its own centre, cover every corner of `stage`. */
export function getCoverScale(shape: HTMLElement, stage: HTMLElement) {
  const shapeRect = shape.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const x = shapeRect.left + shapeRect.width / 2 - stageRect.left;
  const y = shapeRect.top + shapeRect.height / 2 - stageRect.top;
  const reachX = Math.max(x, stageRect.width - x);
  const reachY = Math.max(y, stageRect.height - y);

  // Round shapes need the corner distance; for boxes it is simply generous.
  return (
    (Math.hypot(reachX, reachY) * 2.1) /
    Math.min(shape.offsetWidth, shape.offsetHeight)
  );
}

/** Centre of `node` inside `root`, ignoring transforms still in flight. */
export function getLayoutCentre(node: HTMLElement, root: HTMLElement) {
  let x = node.offsetWidth / 2;
  let y = node.offsetHeight / 2;
  let current: HTMLElement | null = node;

  while (current && current !== root) {
    x += current.offsetLeft;
    y += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }

  return { x, y };
}

export { gsap, ScrollTrigger };
