"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Component,
  useEffect,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { PhoneScreen } from "./ui/PhoneScreen";
import { StartScreen } from "./ui/StartScreen";
import { Board } from "./ui/Board";
import { Poster } from "./ui/Poster";
import { LoadingSign } from "./ui/LoadingSign";
import { menuFonts } from "./ui/fonts";
import menu from "./ui/menu.module.css";
import notice from "./ui/Notice.module.css";
import { openStage, useStage } from "./ui/stage";
import { SimpleGameHUD } from "./ui/SimpleGameHUD";
import { clearDrivingInput, useDrivingInput } from "./physics/useDrivingInput";
import { useGamepad } from "./physics/useGamepad";
import { carPlace } from "./physics/carBody";
import { initialTelemetry, useGameStore } from "./stores/useGameStore";
import { disconnect, loadName, openInvite } from "./multiplayer/connection";
import { leaveRace } from "./race/raceControl";
import { canStart, useRaceStore } from "./race/useRaceStore";
import { GameAudio } from "./audio/GameAudio";
import { loadCarVolumes } from "./audio/useAudioStore";
import { RadioPlayer } from "./radio/RadioPlayer";
import { loadRadio } from "./radio/useRadioStore";
import { loadGarageBuild, useGarageStore } from "./garage/useGarageStore";
import { loadGraphicsSettings } from "./graphics/useGraphicsStore";
import { followWeather, loadWeatherMode } from "./weather/useWeatherStore";

const Garage = dynamic(() => import("./garage/Garage"), { ssr: false, loading: () => <LoadingSign>Opening the workshop...</LoadingSign> });

function DrivingControls() {
  useDrivingInput();
  useGamepad();
  return null;
}

const loadCanvas = () => import("./GameCanvas");
const GameCanvas = dynamic(loadCanvas, {
  ssr: false,
  loading: () => <LoadingSign>Loading the mountain...</LoadingSign>,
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
      <div className={notice.cover}>
        <Poster />
        <Board className={notice.sign} title="The mountain could not load">
          <div className={notice.text}>
            <p>Check your connection, then try again. The game also needs a browser with WebGL.</p>
            <button type="button" className={`${menu.button} ${menu.primary}`} onClick={() => window.location.reload()}>Reload game</button>
            <Link href="/" className={menu.link}>Exit to portfolio</Link>
          </div>
        </Board>
      </div>
    ) : (
      this.props.children
    );
  }
}

/** Android opens a menu with Share under a held finger. Fields keep theirs, for pasting. */
function blockHoldMenu(event: MouseEvent) {
  const touched = (event.nativeEvent as globalThis.PointerEvent).pointerType === "touch" || window.matchMedia("(pointer: coarse)").matches;
  if (touched && !(event.target as Element).closest("input, textarea")) event.preventDefault();
}

export function GentingDriftGame() {
  const stage = useStage(state => state.stage);
  const garageOpen = useGarageStore(state => state.open);
  const openGarage = () => {
    clearDrivingInput();
    // The menu has asked. Someone who joined and is not back in time would start from the workshop.
    if (useRaceStore.getState().own !== null && !canStart()) leaveRace();
    // From the start screen there is no run to keep.
    if (stage === "drive") useGameStore.getState().park(carPlace.read());
    useGarageStore.getState().setOpen(true);
  };
  const closeGarage = () => {
    clearDrivingInput();
    if (stage === "drive") useGameStore.getState().leaveWorkshop();
    useGarageStore.getState().setOpen(false);
  };
  useEffect(() => {
    loadGarageBuild();
    loadGraphicsSettings();
    loadRadio();
    loadCarVolumes();
    loadWeatherMode();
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
  useEffect(followWeather, []);
  // The mountain downloads while the player chooses.
  useEffect(() => { if (stage === "start") loadCanvas().catch(() => {}); }, [stage]);
  return (
    <main
      data-driving-game
      aria-label="Genting Highlands drift game"
      onContextMenu={blockHoldMenu}
      className={`${menu.theme} ${menuFonts} relative h-dvh w-full overflow-hidden bg-(--night)`}
      style={
        {
          // Keeps controls clear of a phone's notch and home bar, as an inset or a padding.
          "--safe": "env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)",
        } as CSSProperties
      }
    >
      <GameBoundary>
        <PhoneScreen>
          {stage !== "opening" && (garageOpen ? <Garage onClose={closeGarage} driving={stage === "drive"} /> : stage === "start" ? <StartScreen onGarage={openGarage} /> : <>
            <DrivingControls />
            <GameCanvas />
            <GameAudio />
            <RadioPlayer />
            <SimpleGameHUD onGarage={openGarage} />
          </>)}
        </PhoneScreen>
      </GameBoundary>
    </main>
  );
}
