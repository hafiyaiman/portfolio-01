import { useAudioStore } from "../audio/useAudioStore.ts";
import { cameraOf } from "../camera/cameraModes.ts";
import { useCameraStore } from "../camera/useCameraStore.ts";
import { COCKPITS } from "../cockpit/cockpits.ts";
import { useCockpitFiles } from "../cockpit/useCockpitFiles.ts";
import { carOf, CARS } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { isPreparing, useGraphicsStore } from "../graphics/useGraphicsStore.ts";
import { connectDualSenseHID } from "../physics/useGamepad.ts";
import { stationOf } from "../radio/stations.ts";
import { radioLine, stepStation, useRadioStore } from "../radio/useRadioStore.ts";
import { shiftsByHand } from "../physics/gears.ts";
import { drivesLevelled, useRaceStore } from "../race/useRaceStore.ts";
import { useControllerSettings } from "../stores/useControllerSettings.ts";
import { useGameStore, type AssistLevel } from "../stores/useGameStore.ts";
import { formatKeyCode, useKeyBindings } from "../stores/useKeyBindings.ts";
import { useTransmissionSettings } from "../stores/useTransmissionSettings.ts";
import { useWeatherStore } from "../weather/useWeatherStore.ts";
import { buildGraphicsRows, conditionsRow, timeRow, weatherRow } from "./graphicsRows.ts";
import { inputHints } from "./inputHints.ts";
import type { MenuRow } from "./RowList";

export const SETTINGS_PAGES = ["Driving", "Graphics", "Sound", "Controls"] as const;
export type SettingsPage = (typeof SETTINGS_PAGES)[number];
export type SettingsRows = Record<SettingsPage, { rows: MenuRow[]; more?: { label: "Advanced" | "More"; rows: MenuRow[] } }>;

const ROAD_CAR_HELP = {
  arcade: "Stability and traction control step in early. The brakes never lock.",
  sport: "Stability and traction control step in later. The brakes never lock.",
  pro: "Stability and traction control are off. The brakes still never lock.",
};
const DRIFT_CAR_HELP = {
  arcade: "Strong stability control and automatic counter-steering. The easiest way to drift.",
  sport: "A little help. The car slides sooner and answers faster.",
  pro: "No help at all. You catch every slide yourself.",
};
const HANDLING: Record<AssistLevel, string> = { arcade: "Arcade", sport: "Sport", pro: "Pro" };
const LEVELS: readonly AssistLevel[] = ["arcade", "sport", "pro"];

const onOff = (on: boolean) => (on ? "On" : "Off");
const percent = (part: number) => `${Math.round(part * 100)}%`;
const nothing = () => {};
const turning = (label: string, value: string, help: string, turn: (by: 1 | -1) => void): MenuRow => ({ label, value, help, isCycler: true, run: () => turn(1), next: () => turn(1), prev: () => turn(-1) });
const louder = (label: string, now: number, help: string, set: (volume: number) => void, step = 0.1) => turning(label, percent(now), help, by => set(Math.round((now + by * step) * 100) / 100));

type Around = {
  touch: boolean;
  pad: { connected: boolean; name: string };
  /** False on Home, where nothing sounds yet. */
  road: boolean;
  /** Opens the controller test. */
  test: () => void;
  /** Opens the editor of the buttons on a touch screen. */
  arrange: () => void;
  /** Opens custom keyboard bindings. */
  keys?: () => void;
  /** Tells how it went, in the line under the rows. */
  say: (text: string) => void;
};

/** Nothing of a cockpit is downloaded before the player asks here or on the road. */
function cockpitRow(): MenuRow {
  const { id, short } = carOf(useGarageStore.getState().build), cockpit = COCKPITS[id], { wanted, download } = useCockpitFiles.getState(), { mode } = useCameraStore.getState();
  if (!cockpit) return { label: "Cockpit", note: "Not for this car", help: `The ${short} has no cockpit yet. These cars have one: ${Object.keys(COCKPITS).map(car => CARS[car as CarId].short).join(", ")}.`, unavailable: true, run: nothing };
  const sit = () => { download(id); useCameraStore.setState({ mode: "cockpit" }); };
  if (!wanted.includes(id)) return { label: "Cockpit", note: `Download, ${cockpit.megabytes} MB`, help: `See the road from the driver's seat of the ${short}. The download starts on the road.`, run: sit };
  return { label: "Cockpit", note: mode === "cockpit" ? "In use" : "Use", help: `Sit in the driver's seat of the ${short}.`, run: sit };
}

/** Every setting of the game as it is now. They count at once. */
export function settingsRows({ touch, pad, road, test, arrange, keys = nothing, say }: Around): SettingsRows {
  const { assistLevel, setAssistLevel, adaptiveTriggerActive } = useGameStore.getState(), { mode, step } = useCameraStore.getState(), camera = cameraOf(mode, useGarageStore.getState().build.car);
  const weather = useWeatherStore.getState(), audio = useAudioStore.getState(), radio = useRadioStore.getState();
  const { dpadSteering, vibration } = useControllerSettings.getState(), hints = inputHints(pad.connected, touch);
  const { drifts } = carOf(useGarageStore.getState().build), station = stationOf(radio.station), graphics = useGraphicsStore.getState();
  const levelled = drivesLevelled(useRaceStore.getState()), manual = shiftsByHand();
  const bind = useKeyBindings.getState().bindings;
  const k = (id: keyof typeof bind) => formatKeyCode(bind[id]);
  const shiftHelp = pad.connected ? "A or Cross shifts up. B or Circle shifts down. RB or R1 is the handbrake."
    : touch ? "Tap + to shift up and − to shift down." : `${k("shiftUp")} shifts up and ${k("shiftDown")} shifts down.`;
  const { rows, advanced } = buildGraphicsRows(graphics, graphics, isPreparing(graphics));
  // Before the first drive there is nothing to unlock yet.
  const locked = audio.status === "locked" && road;
  return {
    Driving: { rows: [
      levelled ? { label: "Handling", note: "Go-kart", help: "In Kelam Kabut every car steers like a go-kart, the same for everybody.", unavailable: true, run: nothing } : turning("Handling", HANDLING[assistLevel], (drifts ? DRIFT_CAR_HELP : ROAD_CAR_HELP)[assistLevel], by => setAssistLevel(LEVELS[(LEVELS.indexOf(assistLevel) + by + LEVELS.length) % LEVELS.length])),
      levelled ? { label: "Transmission", note: "Automatic", help: "In Kelam Kabut every car changes gear by itself.", unavailable: true, run: nothing } : turning("Transmission", manual ? "Manual" : "Automatic", manual
        ? `${shiftHelp} Lift off in gear for engine braking. Stop and shift down through N to R, then use the gas to reverse.`
        : "The car shifts for you. Hold the brake at a stop to reverse.", () => useTransmissionSettings.setState(state => ({ manual: !state.manual }))),
      turning("Camera", camera.name, camera.help, step),
      cockpitRow(),
      conditionsRow(weather.time, weather.choice, weather.setBoth),
      timeRow(weather.time, weather.setTime),
      weatherRow(weather.choice, weather.setChoice),
    ] },
    Graphics: { rows, more: { label: "Advanced", rows: advanced } },
    Sound: {
      rows: [
        turning("Sound", locked ? "Turn on" : onOff(!audio.muted), locked ? hints.audio : "Engine, turbo, tyres and horns.", () => {
          if (!locked && audio.status !== "unavailable") return audio.toggleMuted();
          useAudioStore.setState({ muted: false });
          window.dispatchEvent(new Event("genting-enable-audio"));
        }),
        louder("Volume", audio.volume, "How loud the game is.", audio.setVolume, 0.05),
        turning("Radio", station?.name ?? "Off", station ? `${station.plays}. ${road ? radioLine(radio, audio) : "It plays while you drive."}` : "Live Malaysian radio from RTM. It uses about 30 MB an hour.", stepStation),
        louder("Radio volume", radio.volume, "How loud the radio is beside the car.", radio.setVolume),
      ],
      more: { label: "More", rows: [
        louder("Engine volume", audio.engine, "Your engine, turbo and exhaust.", audio.setEngine),
        louder("Tyre volume", audio.tires, "Your tyres when they slide.", audio.setTires),
        louder("Rain and thunder", audio.weather, "Rain on the car, water under the tyres, and thunder.", audio.setWeather),
        turning("Friends' sound", onOff(audio.friends), "Horns, engines and tyres of the others in your room.", audio.toggleFriends),
      ] },
    },
    Controls: { rows: [
      ...(touch ? [{ label: "Touch layout", note: "Arrange", run: arrange, help: "Move the buttons, the map and the speedometer, change their size, or make them fainter." }] : []),
      ...(touch && !pad.connected ? [] : [{ label: "Keyboard", note: "Customise", run: keys, help: `${k("throttle")} gas, ${k("brake")} brake${manual ? `, ${k("shiftUp")} shift up, ${k("shiftDown")} shift down` : " and reverse"}, ${k("left")} and ${k("right")} steer. ${k("handbrake")} handbrake, ${k("horn")} horn (in the police car, tap for roof lights and siren), ${k("highBeam")} lights, ${k("lookBack")} look back, ${k("radioPrev")} and ${k("radioNext")} radio, ${k("recover")} recover, ${k("usePack")} or Enter use a pack in Kelam Kabut, ${k("recenterCamera")}/${k("toggleCamera")} camera, Esc pause. J and N answer when a race asks.` }]),
      {
        label: "Controller", note: hints.status, run: test,
        help: pad.name ? `${pad.name}. Right trigger gas, left trigger brake, left stick steer, LB horn, press the left stick for the lights, hold it to flash, X or square radio. ${manual ? "A or Cross shifts up. B or Circle shifts down. RB or R1 is the handbrake. " : ""}Press the right stick to join a race. Press this row to test it.` : hints.help,
      },
      turning("D-pad steering", onOff(dpadSteering), "Steer with the D-pad as well as the left stick.", () => useControllerSettings.setState({ dpadSteering: !dpadSteering })),
      turning("Vibration", onOff(vibration), "The controller shakes on kerbs, bumps and slides.", () => useControllerSettings.setState({ vibration: !vibration })),
      {
        label: "Adaptive triggers", note: adaptiveTriggerActive ? "On" : "Connect", help: "For a PlayStation 5 controller on a USB cable, in Chrome or Edge. The triggers push back.",
        run: async () => say(await connectDualSenseHID() ? "The triggers are connected." : "No PlayStation 5 controller was found. Plug it in with a USB cable and use Chrome or Edge."),
      },
    ] },
  };
}
