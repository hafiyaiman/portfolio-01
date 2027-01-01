export type CameraMode = "follow" | "chase" | "sideways" | "low" | "orbit" | "replay" | "free";

/** In the order in which a button steps through them. */
export const CAMERA_MODES: readonly { id: CameraMode; name: string; help: string }[] = [
  { id: "follow", name: "Behind the car", help: "The camera follows the car. Drag to look around while it stands." },
  { id: "chase", name: "Drift chase", help: "Behind the car, swinging round to show its side as it slides." },
  { id: "sideways", name: "Sideways", help: "Beside the car in a slide, with the rear wheel and the smoke in view." },
  { id: "low", name: "Low angle", help: "Close to the road behind the car." },
  { id: "orbit", name: "Orbit", help: "Circles the car in a long slide. For show: left and right can look swapped." },
  { id: "replay", name: "Replay", help: "Roadside and tracking shots, as on television. For show." },
  { id: "free", name: "Free", help: "Drag to look around the car." },
];

const placeOf = (mode: CameraMode) => CAMERA_MODES.findIndex(({ id }) => id === mode);
export const cameraOf = (mode: CameraMode) => CAMERA_MODES[placeOf(mode)];
export const stepMode = (mode: CameraMode, by: 1 | -1) => CAMERA_MODES[(placeOf(mode) + by + CAMERA_MODES.length) % CAMERA_MODES.length].id;

export type DriftMode = Exclude<CameraMode, "follow" | "free">;
export const isDriftMode = (mode: CameraMode): mode is DriftMode => mode !== "follow" && mode !== "free";

/** The camera to start with. Nobody starts with the free one, which does not turn with the car. */
export function readMode(saved: unknown): CameraMode {
  const known = CAMERA_MODES.find(({ id }) => id === saved)?.id;
  return known && known !== "free" ? known : "follow";
}
