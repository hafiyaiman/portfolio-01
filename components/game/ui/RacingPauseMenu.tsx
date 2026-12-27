"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { losesRun, useGameStore, type AssistLevel } from "../stores/useGameStore";
import { useCameraStore } from "../camera/useCameraStore";
import { useControllerSettings } from "../stores/useControllerSettings";
import { connectDualSenseHID, getActiveGamepad } from "../physics/useGamepad";
import { useAudioStore } from "../audio/useAudioStore";
import { ControllerTest } from "./ControllerTest";
import { useGraphicsStore } from "../graphics/useGraphicsStore";
import { useWeatherStore } from "../weather/useWeatherStore";
import { buildGraphicsRows } from "./graphicsRows";
import { inputHints } from "./inputHints";
import { useStage } from "./stage";
import { useTouch } from "./useTouch";
import { newStartQuestion, startPointRow } from "./startPointRow";
import { isComposing, PAUSE_TABS, PauseMenuView, type PauseQuestion, type PauseRow, type PauseTab } from "./PauseMenuView";
import { friendsRows, keepSelection, roomMessage, roomNews, rowId, type Copying, type Places, type Selection } from "./friendsRows";
import { createRoom, inviteLink, joinRoom, leaveRoom, setName } from "../multiplayer/connection";
import { readBests } from "../race/bests";
import type { RaceKind } from "../multiplayer/raceMessages";
import type { RouteId } from "../multiplayer/raceRoutes";
import { leaveRace, startRace, switchToS15 } from "../race/raceControl";
import { raceRows } from "../race/raceRows";
import { boardEmpty, boardMessage, boardRows, type BoardPlace } from "../scores/boardRows";
import { stationOf } from "../radio/stations";
import { radioLine, stepStation, useRadioStore } from "../radio/useRadioStore";
import { loadScores, showMe } from "../scores/scores";
import { useScoreStore } from "../scores/useScoreStore";
import { joinRace } from "../race/useRaceKeys";
import { chooseRoute, racing, startable, useRaceStore, viewOf } from "../race/useRaceStore";
import { teleportTo, whereabouts } from "../multiplayer/teleport";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";

const drive = () => useGameStore.getState().setPaused(false);
/** A second click may not land on the row that took the place of the first. */
const DOUBLE_CLICK_MS = 500;
const RESTART: PauseQuestion = {
  title: "Restart the run?",
  text: "Your drift score will be cleared. Return to the start point?",
  cancel: "Cancel restart",
};
const SWITCH: PauseQuestion = { title: "Switch to the S15?", text: "Your car cannot score drift points.", cancel: "Keep this car" };
const LEAVE: PauseQuestion = { title: "Leave the race?", text: "You will not finish it.", cancel: "Keep racing" };
const RESTART_UNSCORED = { ...RESTART, text: "Return to the start point?" };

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
const SETTINGS_TABS = PAUSE_TABS.filter(tab => tab !== "Drive" && tab !== "Friends" && tab !== "Leaderboard");
const onOff = (on: boolean) => (on ? "On" : "Off");

const nothing = () => {};

const LEADERBOARD_TABS = ["Leaderboard"] as const;

/** The pause menu. With `onClose` it is the settings or the leaderboard of the start screen, without a run to go back to. */
export function RacingPauseMenu({ onGarage = nothing, onClose, leaderboard = false }: { onGarage?: () => void; onClose?: () => void; leaderboard?: boolean }) {
  const tabs: readonly PauseTab[] = leaderboard ? LEADERBOARD_TABS : onClose ? SETTINGS_TABS : PAUSE_TABS;
  const { drifts, id: carId } = carOf(useGarageStore(state => state.build));
  const raceNow = useRaceStore(), raceShown = viewOf(raceNow), inRace = raceShown === "racing" || raceShown === "waiting";
  const containerRef = useRef<HTMLDivElement>(null);
  const room = useRoomStore();
  const [tab, setTab] = useState<PauseTab>(leaderboard ? "Leaderboard" : onClose ? "Graphics" : room.status === "solo" || raceShown === "asking" || inRace ? "Drive" : "Friends");
  const [selection, setSelection] = useState<Selection>({ id: null, index: 0 });
  const setActive = useCallback((index: number) => setSelection({ id: null, index }), []);
  const [copying, setCopying] = useState<Copying | null>(null);
  const [places, setPlaces] = useState<Places>({});
  const driveOnceJoined = useRef(useStage.getState().joining);
  useEffect(() => useStage.setState({ joining: false }), []);
  const statusChangedAt = useRef(-Infinity);
  const [diagnostics, setDiagnostics] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState<"restart" | "start" | "s15" | "leave" | null>(null);
  /** What leaving the race was asked for. */
  const afterRace = useRef<() => void>(nothing);
  // A newly chosen start begins another run, so ask when this one is worth keeping.
  const resume = useCallback(() => {
    if (onClose) return onClose();
    if (!losesRun(useGameStore.getState())) return drive();
    setConfirming("start");
    setActive(0);
    setNotice("");
  }, [onClose, setActive]);
  const back = useCallback(() => {
    if (!confirming) return resume();
    if (confirming === "start") useGameStore.getState().keepRun();
    setConfirming(null);
    setActive(0);
  }, [confirming, resume, setActive]);
  const selectRow = useCallback((index: number) => { setActive(index); setNotice(""); }, [setActive]);

  useEffect(() => useRoomStore.subscribe((now, before) => {
    if (now.status === before.status) return;
    statusChangedAt.current = performance.now();
    if (!inRoom(now.status)) setCopying(null);
    // The address is read after this menu may already be open.
    if (now.status === "invited") setTab("Friends");
    if (now.status !== "joined" || !driveOnceJoined.current) return;
    driveOnceJoined.current = false;
    // Someone typing a name would drive with the rest of it.
    if (!(document.activeElement instanceof HTMLInputElement)) resume();
  }), [resume]);

  const { players } = room;
  useEffect(() => {
    if (tab !== "Friends" || !players.length) return;
    const look = () => {
      const now: Places = Object.fromEntries(players.map(({ slot }) => [slot, whereabouts(slot)]));
      setPlaces(before => (JSON.stringify(now) === JSON.stringify(before) ? before : now));
    };
    const first = setTimeout(look), every = setInterval(look, 500);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [tab, players]);

  // Stores
  const assist = useGameStore((s) => s.assistLevel);
  const startPoint = useGameStore((s) => s.startPoint);
  const runStart = useGameStore((s) => s.runStart);
  // Without a car on the road nothing else watches for a controller.
  const [pad, setPad] = useState("");
  const drivingPad = useGameStore((s) => s.controllerName), driving = useGameStore((s) => s.controllerConnected);
  const controllerName = onClose ? pad : drivingPad, controllerConnected = onClose ? !!pad : driving;
  const score = useGameStore((s) => s.score);
  // A score from the other car stays with the run.
  const scored = drifts || score > 0;
  const camera = useCameraStore((s) => s.mode);
  const dpad = useControllerSettings((s) => s.dpadSteering);
  const vibration = useControllerSettings((s) => s.vibration);
  const adaptiveTriggerActive = useGameStore((s) => s.adaptiveTriggerActive);

  const audioMuted = useAudioStore((s) => s.muted);
  const audioVolume = useAudioStore((s) => s.volume);
  const audioStatus = useAudioStore((s) => s.status);
  const engineVolume = useAudioStore((s) => s.engine), setEngine = useAudioStore((s) => s.setEngine);
  const tireVolume = useAudioStore((s) => s.tires), setTires = useAudioStore((s) => s.setTires);
  const friendsHeard = useAudioStore((s) => s.friends);

  const graphicsSettings = useGraphicsStore((s) => s.settings);
  const autoLevel = useGraphicsStore((s) => s.autoLevel);
  const weatherMode = useWeatherStore((s) => s.mode);

  const touch = useTouch();
  const hints = useMemo(() => inputHints(controllerConnected, touch), [controllerConnected, touch]);

  // Focus container on mount for keyboard listening
  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  // Handling cycler
  const cycleAssist = useCallback(
    (direction: 1 | -1) => {
      const levels: AssistLevel[] = ["arcade", "sport", "pro"];
      const currentIndex = levels.indexOf(assist);
      const nextIndex =
        (currentIndex + direction + levels.length) % levels.length;
      useGameStore.getState().setAssistLevel(levels[nextIndex]);
    },
    [assist],
  );

  // Volume adjuster
  const adjustVolume = useCallback(
    (delta: number) => {
      const nextVol = Math.max(
        0,
        Math.min(1, Math.round((audioVolume + delta) * 100) / 100),
      );
      useAudioStore.getState().setVolume(nextVol);
    },
    [audioVolume],
  );

  const ask = useCallback((about: "restart" | "s15" | "leave") => {
    setConfirming(about);
    setActive(0);
    setNotice("");
  }, [setActive]);
  const askToLeave = useCallback((then: () => void) => {
    afterRace.current = then;
    ask("leave");
  }, [ask]);
  const beginRace = useCallback((kind: "time" | "drift") => {
    const answer = startRace(kind, useRaceStore.getState().route);
    if (answer === "needs-s15") return ask("s15");
    if (answer === "offline") return setNotice("Not connected to the room yet. Try again in a moment.");
    if (answer === "busy") return setNotice("Wait for the race to end.");
    // The race begins at its own start line, whatever start was chosen here.
    useGameStore.getState().keepRun();
    drive();
  }, [ask]);

  const driveRows: PauseRow[] = useMemo(() => {
    const { first, events } = raceRows({
      view: raceShown, startable: startable(raceNow), kind: raceNow.race?.kind ?? null, asked: raceNow.race?.route ?? null, route: raceNow.route, together: inRoom(room.status), drifts, bests: readBests(carId, raceNow.route),
    }, { start: beginRace, choose: chooseRoute, join: () => { joinRace(); drive(); }, leave: () => askToLeave(nothing) });
    const turnCamera = () => useCameraStore.getState().toggleMode();
    return [
      ...first,
      { label: "Resume driving", help: "Continue your run.", run: resume },
      { label: "Workshop", help: "Change the car, its engine, paint and body parts.", run: inRace ? () => askToLeave(onGarage) : onGarage },
      { label: "Recover car", help: `Put the car back on the nearest road.${scored ? " Keep your score." : ""}`, run: () => useGameStore.getState().resetInPlace() },
      ...events,
      ...(inRace ? [] : [
        { label: "Restart run", help: `Return to the chosen start point${scored ? " and clear your score" : ""}.`, run: () => ask("restart") },
        startPointRow(startPoint, runStart, useGameStore.getState().setStartPoint),
      ]),
      {
        label: "Handling", value: HANDLING[assist], isCycler: true, help: (drifts ? DRIFT_CAR_HELP : ROAD_CAR_HELP)[assist],
        run: () => cycleAssist(1), prev: () => cycleAssist(-1), next: () => cycleAssist(1),
      },
      {
        label: "Camera", value: camera === "follow" ? "Behind the car" : "Free", isCycler: true,
        help: camera === "follow" ? "The camera follows the car." : "Drag to look around the car.",
        run: turnCamera, prev: turnCamera, next: turnCamera,
      },
    ];
  }, [ask, askToLeave, assist, beginRace, camera, carId, cycleAssist, drifts, inRace, onGarage, raceNow, raceShown, resume, room.status, runStart, scored, startPoint]);

  const controlsRows: PauseRow[] = useMemo(() => {
    const steer = () => useControllerSettings.setState({ dpadSteering: !dpad });
    const rumble = () => useControllerSettings.setState({ vibration: !vibration });
    return [
      ...(touch && !controllerConnected ? [] : [{ label: "Keyboard", note: "WASD or arrows", unavailable: true, run: nothing, help: "W gas, S brake and reverse, A and D steer. Space handbrake, H horn, F lights: normal, high, off, or hold to flash, Q and E radio, R recover the car, Esc pause. J and N answer when a race asks." }]),
      {
        label: "Controller", note: hints.status, run: () => setDiagnostics(true),
        help: controllerName ? `${controllerName}. Right trigger gas, left trigger brake, left stick steer, LB horn, press the left stick for the lights, hold it to flash, X or square radio. Press the right stick to join a race. Press this row to test it.` : hints.help,
      },
      { label: "D-pad steering", value: onOff(dpad), isCycler: true, help: "Steer with the D-pad as well as the left stick.", run: steer, prev: steer, next: steer },
      { label: "Vibration", value: onOff(vibration), isCycler: true, help: "The controller shakes on kerbs, bumps and slides.", run: rumble, prev: rumble, next: rumble },
      {
        label: "Adaptive triggers", note: adaptiveTriggerActive ? "On" : "Connect", help: "For a PlayStation 5 controller on a USB cable, in Chrome or Edge. The triggers push back.",
        run: async () => {
          const connected = await connectDualSenseHID();
          setNotice(connected ? "The triggers are connected." : "No PlayStation 5 controller was found. Plug it in with a USB cable and use Chrome or Edge.");
        },
      },
    ];
  }, [adaptiveTriggerActive, controllerConnected, controllerName, dpad, hints, touch, vibration]);

  const { station: stationId, volume: radioVolume, signal: radioSignal, setVolume: setRadioVolume } = useRadioStore(), radio = stationOf(stationId);
  const audioRows: PauseRow[] = useMemo(() => {
    // Before the first drive there is nothing to unlock yet.
    const locked = audioStatus === "locked" && !onClose;
    return [
      {
        label: "Sound", value: locked ? "Turn on" : onOff(!audioMuted), isCycler: true, help: locked ? hints.audio : "Engine, turbo, tyres and horns.",
        run: () => {
          if (!locked && audioStatus !== "unavailable") return useAudioStore.getState().toggleMuted();
          useAudioStore.setState({ muted: false });
          window.dispatchEvent(new Event("genting-enable-audio"));
        },
      },
      {
        label: "Volume", value: `${Math.round(audioVolume * 100)}%`, isCycler: true, help: "How loud the game is.",
        run: () => adjustVolume(0.1), prev: () => adjustVolume(-0.05), next: () => adjustVolume(0.05),
      },
      {
        label: "Engine volume", value: `${Math.round(engineVolume * 100)}%`, isCycler: true, help: "Your engine, turbo and exhaust.",
        run: () => setEngine(engineVolume + 0.1), prev: () => setEngine(engineVolume - 0.1), next: () => setEngine(engineVolume + 0.1),
      },
      {
        label: "Tyre volume", value: `${Math.round(tireVolume * 100)}%`, isCycler: true, help: "Your tyres when they slide.",
        run: () => setTires(tireVolume + 0.1), prev: () => setTires(tireVolume - 0.1), next: () => setTires(tireVolume + 0.1),
      },
      {
        label: "Friends' sound", value: onOff(friendsHeard), isCycler: true, help: "Horns, engines and tyres of the others in your room.",
        run: useAudioStore.getState().toggleFriends, prev: useAudioStore.getState().toggleFriends, next: useAudioStore.getState().toggleFriends,
      },
      {
        label: "Radio", value: radio?.name ?? "Off", isCycler: true,
        help: radio ? `${radio.plays}. ${onClose ? "It plays while you drive." : radioLine({ signal: radioSignal, volume: radioVolume }, { muted: audioMuted, volume: audioVolume })}` : "Live Malaysian radio from RTM. It uses about 30 MB an hour.",
        run: () => stepStation(1), prev: () => stepStation(-1), next: () => stepStation(1),
      },
      {
        label: "Radio volume", value: `${Math.round(radioVolume * 100)}%`, isCycler: true, help: "How loud the radio is beside the car.",
        run: () => setRadioVolume(radioVolume + 0.1), prev: () => setRadioVolume(radioVolume - 0.1), next: () => setRadioVolume(radioVolume + 0.1),
      },
    ];
  }, [engineVolume, setEngine, tireVolume, setTires, radio, radioSignal, radioVolume, setRadioVolume, adjustVolume, audioMuted, audioStatus, audioVolume, friendsHeard, hints, onClose]);

  const graphicsRows = useMemo(
    () => buildGraphicsRows({ settings: graphicsSettings, autoLevel }, useGraphicsStore.getState(), { mode: weatherMode, setMode: useWeatherStore.getState().setMode }),
    [graphicsSettings, autoLevel, weatherMode],
  );

  const question = useMemo(() => newStartQuestion(startPoint, runStart, scored), [startPoint, runStart, scored]);
  const confirmationRows: PauseRow[] = useMemo(() => confirming === "start" ? [
    { label: "Keep current run", help: question.keepHelp, run: () => { useGameStore.getState().keepRun(); drive(); } },
    { label: question.start, help: question.startHelp, run: drive },
  ] : confirming === "s15" ? [
    { label: "Switch and start", help: "You race in your S15 and keep it afterwards.", run: () => { setConfirming(null); if (startRace("drift", useRaceStore.getState().route) === "needs-s15") switchToS15(); beginRace("drift"); } },
    { label: "Keep this car", help: "Go back without a race.", run: back },
  ] : confirming === "leave" ? [
    { label: "Keep racing", help: "Go back to the race.", run: drive },
    { label: "Leave race", help: "You drive on freely.", run: () => { setConfirming(null); setActive(0); leaveRace(); afterRace.current(); } },
  ] : [
    { label: "Keep current run", help: `Cancel and keep your current run${scored ? " and score" : ""}.`, run: () => { setConfirming(null); setActive(0); } },
    { label: "Restart from the beginning", help: scored ? "Clear this run’s score and return to the start." : "Return to the start.", run: () => useGameStore.getState().reset() },
  ], [back, beginRace, confirming, question, scored, setActive]);
  const roomRows = useMemo(() => {
    const once = (run: () => void) => () => {
      if (performance.now() - statusChangedAt.current > DOUBLE_CLICK_MS) run();
    };
    const quit = () => { driveOnceJoined.current = false; leaveRoom(); };
    const enter = () => { if (room.code) joinRoom(room.code); };
    return friendsRows(room, copying, {
      create: once(() => { driveOnceJoined.current = false; createRoom(); }),
      join: once(() => { driveOnceJoined.current = true; enter(); }),
      retry: once(enter),
      cancel: once(quit),
      leave: once(inRace ? () => askToLeave(quit) : quit),
      driveAlone: once(() => { quit(); resume(); }),
      teleport: slot => once(() => { if (!teleportTo(slot)) setNotice("Your friend cannot be reached right now."); })(),
      reload: () => window.location.reload(),
      edit: id => containerRef.current?.querySelector<HTMLElement>(`[data-row="${id}"] [data-pause-input]`)?.focus(),
      rename: setName,
      copy: async () => {
        const link = inviteLink(room.code!);
        try {
          // Missing on pages without https.
          await navigator.clipboard.writeText(link);
          setNotice("Link copied. Send it to your friends.");
          setCopying({ link: null, copied: true });
          setTimeout(() => setCopying(now => (now?.copied ? null : now)), 2500);
        } catch {
          setCopying({ link, copied: false });
          setNotice("The browser did not allow copying. Select the link and copy it yourself.");
        }
      },
    }, places, racing(raceNow));
  }, [room, copying, places, resume, inRace, askToLeave, raceNow]);
  const { status: scoresStatus, lists } = useScoreStore(), roomCode = inRoom(room.status) ? room.code : null;
  const [board, setBoard] = useState<{ place: BoardPlace; kind: RaceKind; route: RouteId }>({ place: "global", kind: "time", route: raceNow.route });
  useEffect(() => { if (tab === "Leaderboard") loadScores(roomCode, board.route); }, [tab, roomCode, board.route]);
  const boardNow = { status: scoresStatus, lists, kind: board.kind, route: board.route, together: !!roomCode, place: roomCode ? board.place : "global" as const };
  const scoreRows = boardRows(boardNow, {
    turnPlace: () => setBoard(now => ({ ...now, place: now.place === "global" ? "room" : "global" })),
    turnKind: () => setBoard(now => ({ ...now, kind: now.kind === "time" ? "drift" : "time" })),
    chooseRoute: route => setBoard(now => ({ ...now, route })),
    show: async () => { if (!await showMe(!lists?.shown)) setNotice("Nothing has changed. Check your connection, or finish a race first."); },
    retry: () => loadScores(roomCode, board.route),
  });
  const currentRows: PauseRow[] = confirming ? confirmationRows : tab === "Drive" ? driveRows : tab === "Controls" ? controlsRows : tab === "Audio" ? audioRows : tab === "Friends" ? roomRows : tab === "Leaderboard" ? scoreRows : graphicsRows;
  const kept = keepSelection(selection, currentRows.map(rowId));
  if (kept.id !== selection.id || kept.index !== selection.index) setSelection(kept);
  const active = kept.index;
  const leaveField = useCallback(() => {
    if (!(document.activeElement instanceof HTMLInputElement)) return false;
    document.activeElement.closest("[data-row]")?.querySelector<HTMLElement>("[data-pause-row]")?.focus();
    return true;
  }, []);

  const navigateRow = useCallback((direction: number) => {
    const next = (active + direction + currentRows.length) % currentRows.length;
    setActive(next);
    containerRef.current?.querySelector<HTMLElement>(`[data-pause-row="${next}"]`)?.focus({ preventScroll: true });
  }, [active, currentRows.length, setActive]);

  // The menu hears keys only while focus is inside it, and a removed row takes focus with it.
  useEffect(() => {
    if (diagnostics) return;
    // Focus on its way from a field to the next control is nowhere for a moment.
    const check = setTimeout(() => {
      if (document.activeElement === document.body)
        containerRef.current?.querySelector<HTMLElement>(`[data-pause-row="${active}"]`)?.focus({ preventScroll: true });
    });
    return () => clearTimeout(check);
  }, [active, currentRows, diagnostics]);

  useEffect(() => {
    if (!diagnostics) containerRef.current?.querySelector<HTMLElement>(`[data-pause-row="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, tab, confirming, diagnostics]);

  useEffect(() => {
    if (!diagnostics) return;
    const container = containerRef.current;
    // The test takes focus itself. It was opened from this row.
    return () => { (container?.querySelector<HTMLElement>('[data-row="Controller"] [data-pause-row]') ?? container)?.focus(); };
  }, [diagnostics]);

  useEffect(() => {
    containerRef.current?.querySelector<HTMLElement>('[data-pause-row="0"]')?.focus({ preventScroll: true });
  }, [confirming, tab]);

  const handleTabChange = useCallback((newTab: PauseTab) => {
    setTab(newTab);
    setActive(0);
    setNotice("");
  }, [setActive]);

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Do not let pause shortcuts reach the game's global driving listeners.
      e.stopPropagation();
      if (e.key === "Tab") {
        const root = diagnostics ? containerRef.current?.querySelector<HTMLElement>('[role="dialog"]') : containerRef.current;
        const elements = Array.from(root?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select') ?? []);
        const first = elements[0], last = elements[elements.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === containerRef.current)) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
        return;
      }
      if (e.target instanceof HTMLInputElement) {
        // Every other key belongs to the text.
        if (isComposing(e)) return;
        if (e.key === "Escape") { e.preventDefault(); leaveField(); }
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); navigateRow(e.key === "ArrowUp" ? -1 : 1); }
        return;
      }
      // Held down, Enter would go on to press whatever row comes next.
      if (e.key === "Enter" && e.repeat && (tab === "Friends" || tab === "Leaderboard")) { e.preventDefault(); return; }
      if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).closest("button, a")) return;

      if (e.key === "Escape") {
        e.preventDefault();
        if (diagnostics) setDiagnostics(false);
        else back();
        return;
      }
      if (diagnostics) return;

      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        navigateRow(-1);
        return;
      }

      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        navigateRow(1);
        return;
      }

      if (!confirming && (e.key === "ArrowLeft" || e.key === "a" || e.key === "A")) {
        e.preventDefault();
        const row = currentRows[active];
        if (row?.prev) {
          row.prev();
        } else if (tab !== "Drive" && tabs.length > 1) {
          const tabIndex = tabs.indexOf(tab);
          handleTabChange(tabs[(tabIndex - 1 + tabs.length) % tabs.length]);
        }
        return;
      }

      if (!confirming && (e.key === "ArrowRight" || e.key === "d" || e.key === "D")) {
        e.preventDefault();
        const row = currentRows[active];
        if (row?.next) {
          row.next();
        } else if (row?.isCycler) {
          row.run();
        } else if (tab !== tabs[tabs.length - 1]) {
          const tabIndex = tabs.indexOf(tab);
          handleTabChange(tabs[(tabIndex + 1) % tabs.length]);
        }
        return;
      }

      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        currentRows[active]?.run();
        return;
      }

      if (!confirming && (e.key === "q" || e.key === "Q" || e.key === "PageUp")) {
        e.preventDefault();
        const tabIndex = tabs.indexOf(tab);
        handleTabChange(tabs[(tabIndex - 1 + tabs.length) % tabs.length]);
        return;
      }

      if (!confirming && (e.key === "e" || e.key === "E" || e.key === "PageDown")) {
        e.preventDefault();
        const tabIndex = tabs.indexOf(tab);
        handleTabChange(tabs[(tabIndex + 1) % tabs.length]);
        return;
      }

      if (!confirming && !onClose && (e.key === "r" || e.key === "R")) {
        e.preventDefault();
        useGameStore.getState().resetInPlace();
      }
    },
    [active, currentRows, diagnostics, handleTabChange, tab, tabs, onClose, confirming, back, navigateRow, leaveField],
  );

  // Gamepad polling loop
  const padHistory = useRef({ lastDirTime: 0, wasSelect: true, wasBack: true, wasLeftBumper: true, wasRightBumper: true, wasLeftDir: false, wasRightDir: false });
  useEffect(() => {
    let frame = 0;
    let { lastDirTime, wasSelect, wasBack, wasLeftBumper, wasRightBumper, wasLeftDir, wasRightDir } = padHistory.current;

    const poll = (time: number) => {
      const gp = getActiveGamepad();
      if (onClose) setPad(gp ? gp.id.replace(/\s*\(.*?\)/g, "").trim() || "Controller" : "");
      if (gp && diagnostics) {
        const isBack = !!gp.buttons[1]?.pressed || !!gp.buttons[9]?.pressed;
        if (isBack && !wasBack) setDiagnostics(false);
        wasBack = isBack;
        const test = containerRef.current?.querySelector<HTMLElement>('[role="dialog"]');
        const buttons = [...test?.querySelectorAll<HTMLElement>("button") ?? []], at = buttons.indexOf(document.activeElement as HTMLElement);
        const step = gp.buttons[12]?.pressed ? -1 : gp.buttons[13]?.pressed ? 1 : 0;
        if (step && time - lastDirTime > 180) {
          buttons[(at + step + buttons.length) % buttons.length]?.focus();
          lastDirTime = time;
        }
        const isSelect = !!gp.buttons[0]?.pressed;
        if (isSelect && !wasSelect) buttons[at]?.click();
        wasSelect = isSelect;
      }
      if (gp && !diagnostics) {
        // Vertical navigation
        const up = !!gp.buttons[12]?.pressed || gp.axes[1] < -0.5;
        const down = !!gp.buttons[13]?.pressed || gp.axes[1] > 0.5;
        const vertDir = up ? -1 : down ? 1 : 0;

        if (vertDir !== 0 && time - lastDirTime > 180) {
          navigateRow(vertDir);
          lastDirTime = time;
        }

        // Horizontal adjustment
        const left = !!gp.buttons[14]?.pressed || gp.axes[0] < -0.5;
        const right = !!gp.buttons[15]?.pressed || gp.axes[0] > 0.5;

        if (left && !wasLeftDir) {
          const row = currentRows[active];
          if (row?.prev) row.prev();
        }
        if (right && !wasRightDir) {
          const row = currentRows[active];
          if (row?.next) row.next();
          else if (row?.isCycler) row.run();
        }
        wasLeftDir = left;
        wasRightDir = right;

        // Bumpers
        const lb = !!gp.buttons[4]?.pressed;
        const rb = !!gp.buttons[5]?.pressed;
        if (!confirming && ((lb && !wasLeftBumper) || (rb && !wasRightBumper))) leaveField();
        if (!confirming && lb && !wasLeftBumper) {
          setTab(
            (t) => tabs[(tabs.indexOf(t) - 1 + tabs.length) % tabs.length],
          );
          setActive(0);
          setNotice("");
        }
        if (!confirming && rb && !wasRightBumper) {
          setTab((t) => tabs[(tabs.indexOf(t) + 1) % tabs.length]);
          setActive(0);
          setNotice("");
        }
        wasLeftBumper = lb;
        wasRightBumper = rb;

        // Button A (0)
        const isSelect = !!gp.buttons[0]?.pressed;
        if (isSelect && !wasSelect && !leaveField()) {
          currentRows[active]?.run();
        }
        wasSelect = isSelect;

        // Button B (1) / Start (9)
        const isBack = !!gp.buttons[1]?.pressed || !!gp.buttons[9]?.pressed;
        if (isBack && !wasBack && !leaveField()) {
          back();
        }
        wasBack = isBack;
      }
      frame = requestAnimationFrame(poll);
    };

    frame = requestAnimationFrame(poll);
    return () => {
      padHistory.current = { lastDirTime, wasSelect, wasBack, wasLeftBumper, wasRightBumper, wasLeftDir, wasRightDir };
      cancelAnimationFrame(frame);
    };
  }, [active, currentRows, diagnostics, confirming, back, navigateRow, leaveField, onClose, setActive, tabs]);

  return <PauseMenuView containerRef={containerRef} onKeyDown={handleKeyDown}
    settingsOnly={!!onClose} tabs={tabs} tab={tab} setTab={handleTabChange} active={active} setActive={selectRow}
    title={leaderboard ? "Leaderboard" : onClose ? "Settings" : "Paused"}
    message={tab === "Friends" ? roomMessage(room) : tab === "Leaderboard" ? boardMessage(boardNow) : ""} empty={tab === "Leaderboard" ? boardEmpty(boardNow) : ""} news={tab === "Leaderboard" ? boardMessage(boardNow) || boardEmpty(boardNow) : roomNews(room)}
    rows={currentRows} notice={notice} score={scored ? score : null} controllerConnected={controllerConnected}
    resume={back} question={confirming === "start" ? { ...question, cancel: "Cancel new run" } : confirming === "s15" ? SWITCH : confirming === "leave" ? LEAVE : confirming ? (scored ? RESTART : RESTART_UNSCORED) : null}>
    {diagnostics && <ControllerTest onClose={() => setDiagnostics(false)} />}
  </PauseMenuView>;
}
