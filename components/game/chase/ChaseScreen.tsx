"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Siren, Users } from "lucide-react";
import { leaveHunt } from "../hunt/huntControl";
import { joinRoom, leaveRoom, sendChase } from "../multiplayer/connection";
import { newRoomCode, showCode } from "../multiplayer/protocol";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { leaveRace } from "../race/raceControl";
import { startable, useRaceStore } from "../race/useRaceStore";
import { useGameStore } from "../stores/useGameStore";
import { leaveTandem } from "../tandem/tandemControl";
import { MenuScreen } from "../ui/MenuScreen";
import { openScreen } from "../ui/menuStore";
import { continueDriving, goHome, roomCodeIn, useStage } from "../ui/stage";
import menu from "../ui/menu.module.css";
import { BUST_SHOT_MS, CHASE_FINISH, CHASE_MODES, CHASE_NAMES, type ChaseDriver, type ChaseMode, type ChaseView } from "./chaseMessages";
import { endBustScene, useChaseStore } from "./useChaseStore";
import styles from "./Chase.module.css";

const GOALS: Record<ChaseMode, string> = {
  wanted: "Outlast every other driver. Stay moving when the police close in.",
  teams: "Police box in runners. One runner reaching the escape zone with police off their tail wins for the runners.",
  escape: "Get at least 60% of your team to the escape zone with police off their tail. Stay close to moving teammates to slow captures.",
};
const OUTCOME = { driving: "In pursuit", busted: "Busted", escaped: "Escaped", left: "Withdrawn" };
const role = (driver: ChaseDriver) => driver.role === "police" ? "Police" : "Runner";

function enter(code: string) {
  leaveHunt();
  leaveTandem();
  leaveRace();
  joinRoom(code);
}

export function ChaseFlow() {
  const view = useChaseStore(state => state.view), slot = useRoomStore(state => state.slot);
  const scene = useChaseStore(state => state.scene);
  const started = useRef(0), id = view?.id ?? 0;
  const active = view?.phase === "countdown" || view?.phase === "running";
  const driving = view?.drivers.some(driver => driver.slot === slot && driver.outcome === "driving");
  useEffect(() => {
    if (!active || !driving || started.current === id) return;
    started.current = id;
    leaveHunt();
    leaveTandem();
    const race = useRaceStore.getState().race;
    if (race && race.id < 0) leaveRace();
    continueDriving();
  }, [active, id, driving]);
  useEffect(() => {
    if (!scene) return;
    const timer = window.setTimeout(endBustScene, Math.max(0, scene.started + BUST_SHOT_MS - performance.now()));
    return () => window.clearTimeout(timer);
  }, [scene]);
  return null;
}

const button = (primary = false) => primary ? menu.button + " " + menu.primary : menu.button;

export function ChaseScreen({ onBack }: { onBack: () => void }) {
  const { status, code, slot, chases } = useRoomStore(), view = useChaseStore(state => state.view);
  const raceBusy = useRaceStore(state => !!state.race && state.race.id >= 0 && !startable(state));
  const [choice, choose] = useState<ChaseMode>(view?.mode ?? "wanted");
  const [message, tell] = useState("");
  const pending = useRef<{ code: string; mode: ChaseMode } | null>(null);
  const linked = !!code && (status === "invited" || status === "joined" || status === "connecting" || status === "reconnecting");
  const own = view?.drivers.find(driver => driver.slot === slot);
  const ready = view?.drivers.filter(driver => driver.ready).length ?? 0;
  const minimum = view?.mode === "teams" ? 2 : 1;
  useEffect(() => {
    if (status !== "joined" || !chases || pending.current?.code !== code) return;
    sendChase({ t: "chase-setup", mode: pending.current.mode });
    pending.current = null;
  }, [status, code, chases]);

  const create = () => {
    const nextCode = newRoomCode();
    pending.current = { code: nextCode, mode: choice };
    tell("");
    enter(nextCode);
  };
  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("pursuit-code");
    const found = typeof value === "string" && roomCodeIn(value);
    if (!found) return tell("Enter an Online Room code or invitation link.");
    pending.current = null;
    tell("");
    enter(found);
  };
  const share = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("room", code!);
      await navigator.clipboard.writeText(url.href);
      tell("Invitation link copied.");
    } catch {
      tell("Share the room code above.");
    }
  };
  const exit = () => {
    if (view?.phase === "countdown" || view?.phase === "running") sendChase({ t: "chase-forfeit", id: view.id });
    leaveRoom();
    tell("");
  };
  const missed = code && !linked && status !== "solo";
  const canConfigure = status === "joined" && chases && !raceBusy && (!view || ((view.phase === "lobby" || view.phase === "finished") && view.host === slot));
  return <MenuScreen title="Police Chase" about={view ? CHASE_NAMES[view.mode] : "Pursuits on the Genting climb"} onBack={onBack}>
    <div className={styles.lobby}>
      {(!linked || canConfigure) && <>
        <div className={styles.modes} role="group" aria-label="Pursuit mode">
          {CHASE_MODES.map(mode => <button key={mode} type="button" data-item data-first={mode === choice || undefined}
            aria-pressed={mode === choice} onClick={() => choose(mode)} className={button(mode === choice)}>{CHASE_NAMES[mode]}</button>)}
        </div>
        <p>{GOALS[choice]}</p>
        {canConfigure && <button data-item type="button" className={button(true)} disabled={view?.phase === "lobby" && view.mode === choice}
          onClick={() => sendChase({ t: "chase-setup", mode: choice })}>{view ? "Change pursuit mode" : "Set up pursuit in this room"}</button>}
      </>}
      {!linked && <>
        <button data-item type="button" className={button(true)} onClick={create}><Users size={17} aria-hidden="true" />Create Online Room</button>
        <form className={styles.join} onSubmit={join}>
          <label className={menu.label} htmlFor="pursuit-code">Online Room code</label>
          <div className={styles.actions}>
            <input data-item className={menu.field} name="pursuit-code" id="pursuit-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            <button data-item className={button()} type="submit">Join room</button>
          </div>
        </form>
        {missed && <p role="status">{status === "full" ? "The Online Room is full." : status === "busy" || status === "daily" ? "The room server is at capacity." : "The Online Room could not be reached."}</p>}
      </>}
      {linked && <>
        {view && !canConfigure && <p>{GOALS[view.mode]}</p>}
        {status === "invited" ? <button data-item data-first className={button(true)} onClick={() => enter(code!)}>Join Online Room</button> : <>
          <div className={styles.code}>
            <span>Room <strong>{showCode(code!)}</strong></span>
            {status === "joined" && <button data-item className={button()} onClick={share}>Copy invite link</button>}
          </div>
          {status !== "joined" ? <p role="status">{status === "reconnecting" ? "Reconnecting to the room…" : "Connecting to the room…"}</p> : !chases ? <p role="status">This room server needs the Police Chase update.</p> : raceBusy ? <p role="status">A race is in progress. Set up a pursuit once it ends.</p> : view && <>
            {view.phase === "lobby" ? <>
              <ul className={styles.roster} aria-label="Pursuit lobby">
                {view.drivers.map(driver => <li key={driver.slot}><span>{driver.name}{driver.slot === slot && " (you)"}</span><strong>{driver.ready ? "Ready" : "Waiting"}</strong></li>)}
              </ul>
              <p role="status">{ready} ready · {minimum} needed</p>
              <div className={styles.actions}>
                <button data-item data-first className={button(true)} onClick={() => sendChase({ t: "chase-ready", ready: !own?.ready })}>{own?.ready ? "Cancel ready" : "Ready to drive"}</button>
                {view.host === slot && <button data-item className={button()} disabled={ready < minimum}
                  onClick={() => sendChase({ t: "chase-start" })}>Start pursuit</button>}
              </div>
            </> : view.phase === "finished" ? <Results view={view} /> : <p role="status">{own ? "Pursuit in progress." : "A pursuit is underway. You can join the next round."}</p>}
          </>}
          {view?.phase !== "finished" && <button data-item className={button()} onClick={exit}>{status === "joined" ? "Leave room" : "Cancel connection"}</button>}
        </>}
      </>}
      {message && <p role="status">{message}</p>}
    </div>
  </MenuScreen>;
}

const bySurvival = (a: ChaseDriver, b: ChaseDriver) => b.survived - a.survived || b.metres - a.metres || a.slot - b.slot;
const reopen = () => {
  goHome();
  openScreen("chase");
};
const backToRoom = () => {
  const view = useChaseStore.getState().view;
  if (view?.phase === "finished") useChaseStore.setState({ dismissed: view.id });
  if (useStage.getState().stage === "drive") goHome();
  openScreen("friends");
};
const rematch = () => {
  sendChase({ t: "chase-ready", ready: true });
  reopen();
};

function Results({ view }: { view: ChaseView }) {
  const winning = typeof view.winner === "number" ? view.drivers.find(driver => driver.slot === view.winner)?.name : null;
  const result = view.go === 0 ? "Too few drivers reached the grid" : winning ? winning + " wins" : view.winner === "runners" ? "Runners escaped" : view.winner === "police" ? "Police win" : "Pursuit drawn";
  return <section aria-label="Pursuit results" className={styles.resultsBody}>
    <h2>{result}</h2>
    <ol className={styles.roster}>
      {[...view.drivers].sort(bySurvival).map(driver => <li key={driver.slot}><span>{driver.name} <small>{role(driver)}</small></span>
        <span>{driver.outcome === "driving" ? "Survived" : OUTCOME[driver.outcome]} · {driver.survived}s</span></li>)}
    </ol>
    <div className={styles.actions}>
      <button data-item data-first className={button(true)} onClick={rematch}>Ready for rematch</button>
      <button data-item className={button()} onClick={backToRoom}>Back to Online Room</button>
    </div>
  </section>;
}

const time = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
};

function PursuitMeter({ driver }: { driver: ChaseDriver }) {
  const busted = driver.outcome === "busted";
  const capture = busted ? 100 : Math.max(0, Math.min(99, Math.round(driver.bust * 100)));
  const escape = Math.max(0, Math.min(100, Math.round(driver.quiet * 100)));
  // The Worker can report both while an earlier capture attempt drains. Show the remaining risk first.
  const side = capture > 0 ? "capture" : escape > 0 ? "escape" : "neutral";
  const marker = 50 + (capture > 0 ? -capture : escape) / 2;
  const progress = capture || escape;
  const status = busted ? "Busted" : capture > 0 ? "Capture risk"
    : escape === 100 ? "Contact broken" : escape > 0 ? "Breaking contact" : "";
  const inProgress = progress > 0 && progress < 100;
  const scale = {
    "--marker": marker + "%",
    "--fill-start": Math.min(marker, 50) + "%",
    "--fill-width": Math.abs(marker - 50) + "%",
  } as CSSProperties;

  return <div className={styles.pursuitMeter} data-side={side} data-urgent={capture >= 70 || undefined}>
    <div className={styles.meterEnds} aria-hidden="true"><span>Capture</span><span>Break free</span></div>
    <div className={styles.meterTrack} style={scale} role="meter" aria-label="Pursuit pressure"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={marker}
      aria-valuetext={inProgress ? status + ", " + progress + "%" : status || "Neither side gaining"}>
      <span className={styles.meterFill} aria-hidden="true" />
      <span className={styles.meterMarker} aria-hidden="true" />
    </div>
    {status && <p className={styles.meterStatus} role={busted ? "status" : undefined}>
      {status}{inProgress && <b>{progress}%</b>}
    </p>}
  </div>;
}

export function ChaseHud() {
  const { view, dismissed, scene } = useChaseStore(), { slot, status } = useRoomStore();
  const [results, showResults] = useState<number | null>(null);
  if (scene) return <aside className={styles.bustShot} aria-label="Police capture">
    <div><strong role="status">Busted</strong><button type="button" className={button()} onClick={endBustScene}>Skip</button></div>
  </aside>;
  if (!view) return null;
  const own = view.drivers.find(driver => driver.slot === slot);
  if (view.phase === "lobby") return own && !own.ready ? <aside className={styles.hud} aria-label="Pursuit invitation">
    <button type="button" className={button()} onClick={() => {
      openScreen("chase");
      useGameStore.getState().setPaused(true);
    }}>Join {CHASE_NAMES[view.mode]}</button>
  </aside> : null;
  if (view.phase === "finished") {
    if (!own || dismissed === view.id) return null;
    if (view.captureFinished && own.outcome === "driving" && results !== view.id) return <aside className={styles.hud} aria-label="Pursuit ended">
      <button type="button" className={button()} onClick={() => showResults(view.id)}>Pursuit results</button>
    </aside>;
    return <MenuScreen title="Pursuit results" about={CHASE_NAMES[view.mode]} onBack={backToRoom} back="Online Room"><Results view={view} /></MenuScreen>;
  }
  if (!own) return null;
  const runner = own.role === "runner", driving = own.outcome === "driving";
  const countdown = view.phase === "countdown", goal = Math.max(0, CHASE_FINISH - own.at);
  const escape = runner && view.mode !== "wanted"
    ? goal > 0 ? "Escape " + Math.ceil(goal).toLocaleString() + " m uphill" : "Lose the police to escape"
    : null;
  const badge = !driving ? OUTCOME[own.outcome] : !runner ? "Police unit" : own.level ? "Heat " + own.level : "Clear";
  const busting = runner && driving && !countdown && own.bust > 0;
  const busted = own.outcome === "busted";
  const breaking = runner && driving && !countdown && own.quiet > 0 && own.quiet < 1;
  const nearest = own.nearest === null ? (runner ? "Police out of range" : "Runners out of range")
    : (runner ? "Police " : "Nearest runner ") + own.nearest + " m";
  const warning = status === "reconnecting" ? "Reconnecting…" : countdown ? view.staging ? "Loading grid…" : "Get ready"
    : !driving ? null : own.roadblock !== null ? "Roadblock " + own.roadblock + " m"
      : busting || breaking ? null : runner && own.nearest !== null && own.nearest < 45 ? nearest : escape;
  return <aside className={styles.hud} aria-label="Police pursuit">
    <div className={styles.strip}>
      <div className={styles.identity}>
        <span className={styles.pursuitName}>Pursuit</span>
        <strong className={styles.team} data-role={own.role}><Siren size={14} aria-hidden="true" />{badge}</strong>
        {runner && driving && <div className={styles.heat} aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => <i key={index} data-lit={index < own.level || undefined} />)}
        </div>}
      </div>
      {!view.staging && <b className={styles.clock}>{time((countdown ? view.go : view.ends) - view.now)}</b>}
      <details className={styles.details}>
        <summary aria-label="Pursuit details and standings">Details</summary>
        <div className={styles.detailPanel}>
          <strong>{CHASE_NAMES[view.mode]}</strong>
          <p>{nearest}</p>
          {escape && <p>{escape}</p>}
          {view.mode === "escape" && <p>{view.drivers.filter(driver => driver.outcome === "escaped").length} of {Math.ceil(view.drivers.length * 0.6)} needed at the escape zone</p>}
          <ol className={styles.roster}>{[...view.drivers].sort(bySurvival).map(driver => <li key={driver.slot}>
            <span>{driver.name} <small>{role(driver)}</small></span><span>{OUTCOME[driver.outcome]} · {driver.survived}s</span>
          </li>)}</ol>
        </div>
      </details>
    </div>
    {runner && !countdown && (driving || busted) && <PursuitMeter driver={own} />}
    {warning && <p className={styles.warning}>{warning}</p>}
  </aside>;
}
