"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Component,
  useEffect,
  type CSSProperties,
  type ReactNode,
} from "react";
import { PhoneScreen } from "./ui/PhoneScreen";
import { StartScreen } from "./ui/StartScreen";
import { openStage, useStage } from "./ui/stage";
import { SimpleGameHUD } from "./ui/SimpleGameHUD";
import { clearDrivingInput, useDrivingInput } from "./physics/useDrivingInput";
import { useGamepad } from "./physics/useGamepad";
import { carPlace } from "./physics/carBody";
import { initialTelemetry, useGameStore } from "./stores/useGameStore";
import { disconnect, loadName, openInvite } from "./multiplayer/connection";
import { GameAudio } from "./audio/GameAudio";
import { loadGarageBuild, useGarageStore } from "./garage/useGarageStore";
import { loadGraphicsSettings } from "./graphics/useGraphicsStore";

const Garage = dynamic(() => import("./garage/Garage"), { ssr: false, loading: () => <p className="p-10 text-white">Opening workshop...</p> });

function DrivingControls() {
  useDrivingInput();
  useGamepad();
  return null;
}

const loadCanvas = () => import("./GameCanvas");
const GameCanvas = dynamic(loadCanvas, {
  ssr: false,
  loading: () => (
    <p
      className="grid h-full place-items-center font-mono text-sm text-white"
      role="status"
    >
      Loading mountain pass...
    </p>
  ),
});

class GameBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="absolute inset-0 z-30 grid place-content-center gap-4 bg-zinc-950 p-8 text-white">
        <h1 className="text-2xl">The mountain could not load.</h1>
        <p>Check WebGL support and your connection, then try again.</p>
        <button className="border p-3" onClick={() => window.location.reload()}>
          Reload game
        </button>
        <Link href="/">Back to portfolio</Link>
      </div>
    ) : (
      this.props.children
    );
  }
}

export function GentingDriftGame() {
  const stage = useStage(state => state.stage);
  const garageOpen = useGarageStore(state => state.open);
  const openGarage = () => {
    clearDrivingInput();
    useGameStore.getState().park(carPlace.read());
    useGarageStore.getState().setOpen(true);
  };
  const closeGarage = () => {
    clearDrivingInput();
    useGameStore.getState().leaveWorkshop();
    useGarageStore.getState().setOpen(false);
  };
  useEffect(() => {
    loadGarageBuild();
    loadGraphicsSettings();
    useGarageStore.getState().setOpen(false);
    useGameStore.setState((state) => ({
      ...initialTelemetry,
      controllerConnected: state.controllerConnected,
      controllerName: state.controllerName,
      adaptiveTriggerActive: state.adaptiveTriggerActive,
      paused: false,
      runStart: state.startPoint,
      resumeAt: null,
      resetId: 0,
      softResetId: 0,
    }));
    loadName();
    // The menu asks before joining. This has to follow the reset above.
    const invited = openInvite();
    if (invited) useGameStore.setState({ paused: true });
    // Measurements start on the road.
    openStage(invited || new URLSearchParams(window.location.search).has("perf"));
    return disconnect;
  }, []);
  // The mountain downloads while the player chooses.
  useEffect(() => { if (stage === "start") loadCanvas().catch(() => {}); }, [stage]);
  return (
    <main
      data-driving-game
      aria-label="Genting Highlands drift game"
      className="relative h-dvh w-full overflow-hidden bg-[var(--panel)]"
      style={
        {
          "--panel": "oklch(0.19 0.006 286)",
          "--ink": "oklch(0.97 0.003 286)",
          "--muted": "oklch(0.72 0.014 286)",
          "--line": "oklch(0.82 0.008 286)",
          "--accent": "oklch(0.9 0.17 112)",
          // Keeps controls clear of a phone's notch and home bar, as an inset or a padding.
          "--safe": "env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)",
        } as CSSProperties
      }
    >
      <GameBoundary>
        <PhoneScreen>
          {stage === "start" ? <StartScreen /> : stage === "drive" && (garageOpen ? <Garage onClose={closeGarage} /> : <>
            <DrivingControls />
            <GameCanvas />
            <GameAudio />
            <SimpleGameHUD onGarage={openGarage} />
          </>)}
        </PhoneScreen>
      </GameBoundary>
    </main>
  );
}
