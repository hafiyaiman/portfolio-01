"use client";

import { create } from "zustand";
import type { StartPoint } from "../environment/route.ts";
import type { RoutePlace } from "../physics/routeTracker.ts";

export type Telemetry = {
  positionX: number;
  positionZ: number;
  /** Metres from Genting Sempah along the climb and the loop. */
  routeDistance: number;
  /** Straight-line metres from the start point of this run. */
  fromStart: number;
  /** Name of the area the car is in; empty until it is known. */
  area: string;
  heading: number;
  speed: number;
  signedSpeed: number;
  braking: boolean;
  gear: number;
  rpm: number;
  boost: number;
  throttle: number;
  tireSlip: number;
  angle: number;
  score: number;
  multiplier: number;
  drifting: boolean;
  grounded: number;
  /** Share of its dry grip that the road leaves the tires. */
  grip: number;
  /** The anti-lock brakes and the stability control are at work. */
  abs: boolean;
  stability: boolean;
  controllerConnected: boolean;
  controllerName: string;
  adaptiveTriggerActive: boolean;
};

export const initialTelemetry: Telemetry = {
  positionX: 0,
  positionZ: 0,
  routeDistance: 0,
  fromStart: 0,
  area: "",
  heading: 0,
  speed: 0,
  signedSpeed: 0,
  braking: false,
  gear: 1,
  rpm: 950,
  boost: 0,
  throttle: 0,
  tireSlip: 0,
  angle: 0,
  score: 0,
  multiplier: 1,
  drifting: false,
  grounded: 0,
  grip: 1,
  abs: false,
  stability: false,
  controllerConnected: false,
  controllerName: "",
  adaptiveTriggerActive: false,
};

export type AssistLevel = "arcade" | "sport" | "pro";
export type ResetKind = "in-place" | "new-game";

export function notifyCameraReset() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("genting-reset-camera"));
}

export function initAssistFromStorage() {
  if (typeof window === "undefined") return;
  try {
    const saved = localStorage.getItem("genting_drift_assist");
    if (saved === "arcade" || saved === "sport" || saved === "pro") {
      useGameStore.setState({ assistLevel: saved });
    }
  } catch {}
}

export const START_ORDER: readonly StartPoint[] = ["sempah", "gohtong", "resort", "papanSuhu"];
const START_KEY = "genting_drift_start";

function savedStart(): StartPoint {
  if (typeof window === "undefined") return START_ORDER[0];
  try {
    const saved = localStorage.getItem(START_KEY);
    return START_ORDER.find((start) => start === saved) ?? START_ORDER[0];
  } catch {
    return START_ORDER[0];
  }
}

// Closer to its start than this, a car without a score has nothing to lose.
const NEAR_START = 100;

/** Whether driving on would replace a run worth keeping, because another start was chosen. */
export function losesRun(state: Pick<GameState, "startPoint" | "runStart" | "score" | "fromStart">) {
  return state.startPoint !== state.runStart && (state.score > 0 || state.fromStart > NEAR_START);
}

type GameState = Telemetry & {
  paused: boolean;
  /** The road is not there for the first time yet. Until then neither pause nor its menu shows. */
  loading: boolean;
  resetId: number;
  softResetId: number;
  assistLevel: AssistLevel;
  /** Start chosen in the menu. A new run begins there once driving resumes. */
  startPoint: StartPoint;
  /** Start of the current run. */
  runStart: StartPoint;
  /** Where the car was left for the workshop. Null when the run began at its start point. */
  resumeAt: (RoutePlace & { score: number }) | null;
  setPaused: (paused: boolean) => void;
  setAssistLevel: (level: AssistLevel) => void;
  setStartPoint: (start: StartPoint) => void;
  reset: (kind?: ResetKind) => void;
  resetInPlace: () => void;
  /** Drops a start that was chosen but not driven yet. */
  keepRun: () => void;
  /** Pauses and remembers the car's place. Without one, an earlier place is kept. */
  park: (place: RoutePlace | null) => void;
  /** Builds the car again, for another one, and drives on. Without a place, an earlier one is kept. */
  rebuildCar: (place: RoutePlace | null) => void;
  /** Continues the parked run. */
  leaveWorkshop: () => void;
};

function makeTelemetryReset(
  telemetry: Pick<
    Telemetry,
    "controllerConnected" | "controllerName" | "adaptiveTriggerActive"
  >,
  score: number,
) {
  return {
    ...initialTelemetry,
    controllerConnected: telemetry.controllerConnected,
    controllerName: telemetry.controllerName,
    adaptiveTriggerActive: telemetry.adaptiveTriggerActive,
    score,
    gear: 1,
    rpm: 950,
    boost: 0,
    throttle: 0,
    tireSlip: 0,
    angle: 0,
    multiplier: 1,
    drifting: false,
    grounded: 0,
    braking: false,
    signedSpeed: 0,
  };
}

const firstStart = savedStart();

// Physics writes via setState; the HUD subscribes imperatively, avoiding 60Hz React renders.
export const useGameStore = create<GameState>((set, get) => ({
  ...initialTelemetry,
  paused: false,
  loading: false,
  resetId: 0,
  softResetId: 0,
  assistLevel: "sport",
  startPoint: firstStart,
  runStart: firstStart,
  resumeAt: null,
  setPaused: (paused) => {
    if (!paused && get().startPoint !== get().runStart) get().reset();
    else set({ paused });
  },
  setStartPoint: (startPoint) => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(START_KEY, startPoint);
      } catch {}
    }
    set({ startPoint });
  },
  setAssistLevel: (assistLevel) => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("genting_drift_assist", assistLevel);
      } catch {}
    }
    set({ assistLevel });
  },
  // A recovered car stays where it is, so a start that was chosen but not driven yet is dropped.
  resetInPlace: () => {
    get().keepRun();
    get().reset("in-place");
  },
  keepRun: () => {
    if (get().startPoint !== get().runStart) get().setStartPoint(get().runStart);
  },
  park: (place) =>
    set((state) => ({
      ...makeTelemetryReset(state, state.score),
      positionX: state.positionX,
      positionZ: state.positionZ,
      heading: state.heading,
      routeDistance: state.routeDistance,
      area: state.area,
      fromStart: state.fromStart,
      paused: true,
      resumeAt: place ? { ...place, score: state.score } : state.resumeAt,
    })),
  rebuildCar: (place) => {
    const { paused } = get();
    get().park(place);
    set((state) => ({ paused, resetId: state.resetId + 1 }));
  },
  leaveWorkshop: () => {
    if (losesRun(get())) get().keepRun();
    get().setPaused(false);
  },
  reset: (kind = "new-game") =>
    set((state) => {
      notifyCameraReset();
      if (kind === "in-place") {
        return {
          ...makeTelemetryReset(state, state.score),
          assistLevel: state.assistLevel,
          paused: false,
          softResetId: state.softResetId + 1,
        };
      }
      return {
        ...initialTelemetry,
        controllerConnected: state.controllerConnected,
        controllerName: state.controllerName,
        adaptiveTriggerActive: state.adaptiveTriggerActive,
        assistLevel: state.assistLevel,
        paused: false,
        runStart: state.startPoint,
        resumeAt: null,
        resetId: state.resetId + 1,
        softResetId: 0,
      };
    }),
}));

if (typeof window !== "undefined") {
  (window as unknown as { __GAME_STORE__: typeof useGameStore }).__GAME_STORE__ = useGameStore;
}
