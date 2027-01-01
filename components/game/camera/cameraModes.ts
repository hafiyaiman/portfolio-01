import { hasCockpit } from "../cockpit/cockpits.ts";
import type { CarId } from "../garage/catalog.ts";

export type CameraMode = "follow" | "close" | "bonnet" | "bumper" | "cockpit" | "chase" | "sideways" | "low" | "orbit" | "replay" | "free";

/** In the order in which a button steps through them. */
export const CAMERA_MODES: readonly { id: CameraMode; name: string; help: string }[] = [
  { id: "follow", name: "Behind the car", help: "The camera follows the car. Drag to look around while it stands." },
  { id: "close", name: "Close chase", help: "Nearer and lower behind the car. Drag to look around while it stands." },
  { id: "bonnet", name: "Bonnet", help: "Over the bonnet, as the driver sees the road." },
  { id: "bumper", name: "Bumper", help: "Low at the front, with nothing but road before it." },
  { id: "cockpit", name: "Cockpit", help: "From the driver's seat. It is downloaded the first time, and Bonnet shows until it is here." },
  { id: "chase", name: "Drift chase", help: "Behind the car, swinging round to show its side as it slides." },
  { id: "sideways", name: "Sideways", help: "Beside the car in a slide, with the rear wheel and the smoke in view." },
  { id: "low", name: "Low angle", help: "Close to the road behind the car." },
  { id: "orbit", name: "Orbit", help: "Circles the car in a long slide. For show: left and right can look swapped." },
  { id: "replay", name: "Replay", help: "Roadside and tracking shots, as on television. For show." },
  { id: "free", name: "Free", help: "Drag to look around the car." },
];

/** What the chosen camera is in this car: without a cockpit, Cockpit is Bonnet. */
export const modeIn = (car: CarId, mode: CameraMode): CameraMode => mode === "cockpit" && !hasCockpit(car) ? "bonnet" : mode;
export const cameraOf = (mode: CameraMode, car: CarId) => CAMERA_MODES.find(({ id }) => id === modeIn(car, mode))!;
export function stepMode(mode: CameraMode, by: 1 | -1, car: CarId) {
  const modes = CAMERA_MODES.filter(({ id }) => modeIn(car, id) === id), at = modes.indexOf(cameraOf(mode, car));
  return modes[(at + by + modes.length) % modes.length].id;
}

/** Fixed to the car. */
export type OnboardMode = "bonnet" | "bumper" | "cockpit";
export const isOnboard = (mode: CameraMode): mode is OnboardMode => mode === "bonnet" || mode === "bumper" || mode === "cockpit";
export type DriftMode = Exclude<CameraMode, "follow" | "close" | "free" | OnboardMode>;
export const isDriftMode = (mode: CameraMode): mode is DriftMode => mode !== "follow" && mode !== "close" && mode !== "free" && !isOnboard(mode);

/** The camera to start with. Nobody starts with the free one, which does not turn with the car. */
export function readMode(saved: unknown): CameraMode {
  const known = CAMERA_MODES.find(({ id }) => id === saved)?.id;
  return known && known !== "free" ? known : "follow";
}
