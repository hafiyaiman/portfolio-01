"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { useQuality } from "../graphics/useGraphicsStore";
import { net, serverClock } from "../multiplayer/connection";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { isScoredKind, type EveningRow, type RaceView } from "../multiplayer/raceMessages";
import { finishOf, RACE_ROUTES, wayOf } from "../multiplayer/raceRoutes";
import { useGameStore } from "../stores/useGameStore";
import { resultStanding, scoreLine, showName, type Standings } from "../scores/scoreText";
import { useScoreStore } from "../scores/useScoreStore";
import { hudInterval, writeText } from "../ui/hudWrite";
import { useTouch } from "../ui/useTouch";
import menu from "../ui/menu.module.css";
import { openRace } from "./raceChoice";
import * as control from "./raceControl";
import { activeRun } from "./raceRun";
import { placeText } from "../packs/packWords";
import { ownPacks, packsOf, usePackStore } from "../packs/usePackStore";
import { countdownSign } from "./raceSteps";
import { clockText, eveningLine, EVENTS, formatPoints, formatTime, funnyLine, listRows, popupText, resultRows, resultTitle } from "./raceText";
import { joinRace, raceAgain, useRaceKeys } from "./useRaceKeys";
import { ownRacer, startable, useRaceStore, viewOf } from "./useRaceStore";
import styles from "./RaceHud.module.css";

export const MISSED = "Missed a part of the road. Recover the car to go on.";

/** Room for four drivers only: a phone, or a low window. */
const SMALL = "(pointer: coarse), (max-height: 680px)";
const subscribeSmall = (changed: () => void) => {
  const query = window.matchMedia(SMALL);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const useSmall = () => useSyncExternalStore(subscribeSmall, () => window.matchMedia(SMALL).matches, () => false);

/** The server's clock, a few times a second. */
function useServerNow() {
  const [now, setNow] = useState(() => serverClock.now(net.now()));
  useEffect(() => {
    const timer = setInterval(() => setNow(serverClock.now(net.now())), 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** A race can be answered and started now: alone, or with the room connected. */
const useConnected = () => useRoomStore(({ status }) => status !== "reconnecting" && status !== "connecting");

// A button that keeps the focus would take the next press of Space, which is the handbrake.
const keepFocus = (event: MouseEvent) => event.preventDefault();

function Choice({ yes, unavailable, hint, run, children }: { yes?: boolean; unavailable?: boolean; hint: string | null; run: () => void; children: ReactNode }) {
  return <button type="button" className={`${menu.button} ${styles.choice} ${yes && !unavailable ? menu.primary : ""}`} aria-disabled={unavailable || undefined} onMouseDown={keepFocus} onClick={run}>
    {hint && !unavailable && <kbd className={styles.hint}>{hint}</kbd>}{children}
  </button>;
}

/** What to press, where no finger is meant to. */
function useKeyHints(): [yes: string | null, no: string | null] {
  const touch = useTouch(), controller = useGameStore(state => state.controllerConnected);
  return controller ? ["R3", "L3"] : touch ? [null, null] : ["J", "N"];
}

function Popup({ race }: { race: RaceView }) {
  const now = useServerNow(), { drifts } = carOf(useGarageStore(state => state.build)), [yes, no] = useKeyHints();
  const connected = useConnected(), { title, text, join } = popupText(race, now, drifts);
  return <section className={styles.popup} aria-label="Invitation to race">
    <div className={styles.words}><p className={styles.title}>{title}</p><p className={styles.small}>{connected ? text : "Connection lost. Reconnecting."}</p></div>
    <div className={styles.choices}>
      <Choice yes unavailable={!connected} hint={yes} run={joinRace}>{join}</Choice>
      <Choice hint={no} run={() => control.answerRace(false)}>Not now</Choice>
    </div>
  </section>;
}

function Waiting({ race }: { race: RaceView }) {
  const seconds = popupText(race, useServerNow(), true).text.match(/Starts.*/)![0];
  return <div className={styles.clock}><span>{EVENTS[race.kind]}</span><span>{seconds}</span></div>;
}

function aim({ kind, route, racers }: RaceView) {
  const { goal } = RACE_ROUTES[route];
  if (kind === "pack") return racers.length === 1 ? "A practice lap round the resort" : `${racers.length} drivers. First round the resort wins`;
  if (racers.length === 1) return kind === "time" ? `Beat the clock to ${goal}` : `Drift all the way to ${goal}`;
  return `${racers.length} drivers. ${kind === "time" ? `First to ${goal} wins` : "Most drift points wins"}`;
}

function Racing({ race, own }: { race: RaceView; own: number }) {
  const main = useRef<HTMLElement>(null), detail = useRef<HTMLSpanElement>(null), sign = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false), [missed, setMissed] = useState(false);
  const { effects } = useQuality(), small = useSmall(), { kind, route } = race, before = aim(race);
  const order = usePackStore(({ view }) => packsOf(view, race)?.order ?? null);
  useEffect(() => {
    const interval = hudInterval(effects);
    let frame = 0, writtenAt = -Infinity;
    const write = (now: number) => {
      frame = requestAnimationFrame(write);
      if (now - writtenAt < interval - 4) return;
      writtenAt = now;
      const elapsed = control.elapsed(), run = activeRun.current;
      const [big, line] = elapsed < 0 ? ["", before] : clockText(kind, { elapsed, time: run?.time ?? null, points: run?.points ?? 0, farthest: run?.farthest ?? 0, finish: finishOf(route) });
      // With packs the place matters more than the time.
      const { race: latest } = useRaceStore.getState(), packs = kind === "pack" ? ownPacks() : null, place = packs && latest && elapsed >= 0 ? placeText(packs.order, latest.racers, own) : null;
      writeText(sign.current, countdownSign(elapsed) ?? "");
      writeText(main.current, place ?? big);
      writeText(detail.current, place ? `${big}, ${line}` : line);
      setGone(elapsed >= 0);
      setMissed(!!run?.missed);
    };
    frame = requestAnimationFrame(write);
    return () => cancelAnimationFrame(frame);
  }, [before, effects, kind, own, route]);
  return <>
    <div className={styles.clock}><strong ref={main} /><span ref={detail} /></div>
    <div ref={sign} className={styles.sign} aria-hidden="true" />
    {gone && race.racers.length > 1 && <ol className={styles.list} aria-label="Drivers in this race">
      {listRows(race, own, small ? 4 : 8, order).map(({ grid, place, name, detail, you }) => <li key={grid} className={you ? styles.you : undefined}>
        <span>{place}</span><span className={styles.name}>{you ? "You" : name}</span><span>{detail}</span>
      </li>)}
    </ol>}
    <div className={styles.missed} role="status" data-missed={missed || undefined}>{missed && <p>{MISSED}</p>}</div>
  </>;
}

/** Pauses, because the Race screen is a menu. */
function changeRace({ kind, route, road }: RaceView) {
  control.closeResult();
  useGameStore.getState().setPaused(true);
  openRace({ kind, route, road });
}

/** How much better a new best is than the one before it. */
function gained({ kind }: RaceView, result: number, before: number | null) {
  if (before === null) return null;
  return kind === "time" ? `${((Math.floor(before / 100) - Math.floor(result / 100)) / 10).toFixed(1)} s faster than before` : `${formatPoints(result - before)} points more than before`;
}

/** The run alone: its result, and who is next to beat. */
function Own({ race, result, newBest, standing, score }: { race: RaceView; result: number; newBest: boolean; standing: Standings | null; score: string | null }) {
  const before = useRaceStore(state => state.before), inWords = (result: number) => (race.kind === "drift" ? formatPoints(result) : formatTime(result)), more = newBest ? gained(race, result, before) : null;
  return <div className={`${styles.own} ${standing?.rows.length ? styles.among : ""}`}>
    <div>
      <p className={styles.big}>{inWords(result)}{standing?.place && <span> {standing.place}</span>}</p>
      {more && <p className={styles.small}>{more}</p>}
      {(standing?.line || score) && <p className={styles.score}>{standing ? standing.line : score}</p>}
    </div>
    {!!standing?.rows.length && <div>
      {standing.heading && <h3>{standing.heading}</h3>}
      <ol className={styles.places} aria-label="Your place on the leaderboard">
        {standing.rows.map(row => <li key={row.place} value={row.place} className={row.you ? styles.you : undefined} aria-current={row.you || undefined}>
          <span>{row.place}</span><span className={styles.name}>{row.you ? "You" : showName(row, standing.rows)}</span><span>{inWords(row.result)}</span>
        </li>)}
      </ol>
    </div>}
  </div>;
}

/** One line about the hits, once a race of several drivers is over. */
const funny = ({ hits, racers }: RaceView) => (hits && racers.length > 1 ? funnyLine(hits, grid => racers.find(racer => racer.grid === grid)?.name ?? "Somebody") : null);

/** The places of a pack race, with the points of the evening once it is over. */
function PackPlaces({ race, own, evening }: { race: RaceView; own: number; evening: EveningRow[] }) {
  const leads = eveningLine(evening), list = useRef<HTMLDivElement>(null), mine = useRef<HTMLTableRowElement>(null);
  // On a phone eight do not fit, and the last would not see themselves.
  useLayoutEffect(() => {
    if (list.current && mine.current) list.current.scrollTop += Math.max(0, mine.current.getBoundingClientRect().bottom - list.current.getBoundingClientRect().bottom);
  }, []);
  return <>
    <div ref={list} className={`${styles.places} ${styles.points}`} tabIndex={0} role="region" aria-label="Places and points">
      <table>
        <thead><tr><th scope="col"><span className="sr-only">Place</span></th><th scope="col"><span className="sr-only">Driver</span></th><th scope="col"><span className="sr-only">Time</span></th><th scope="col">Points</th><th scope="col">Evening</th></tr></thead>
        <tbody>{resultRows(race, own).map(({ grid, place, name, detail, you }) => {
          const row = evening.find(one => one.grid === grid);
          return <tr key={grid} ref={you ? mine : undefined} className={you ? styles.you : undefined}>
            <td>{place ?? <span aria-hidden="true">-</span>}</td><th scope="row" className={styles.name}>{you ? "You" : name}</th><td>{detail}</td><td>{row?.added ? `+${row.added}` : 0}</td><td>{row?.points ?? 0}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {leads && <p className={`${styles.small} ${styles.leads}`}>{leads}</p>}
  </>;
}

function Result({ race, own, newBest, standing, score }: { race: RaceView; own: number; newBest: boolean; standing: Standings | null; score: string | null }) {
  const [yes, no] = useKeyHints(), free = useRaceStore(startable), connected = useConnected(), { drifts, short } = carOf(useGarageStore(state => state.build));
  const me = race.racers.find(({ grid }) => grid === own), alone = race.racers.length === 1 && me?.outcome === "finished", hits = funny(race);
  return <section className={styles.result} aria-label="Result of the race">
    <h2>{resultTitle(race, own, newBest)}</h2>
    <p className={styles.small}>{EVENTS[race.kind]}, {wayOf(race.route)}, {short}{newBest && race.racers.length > 1 ? ". Your new best" : ""}</p>
    {alone ? <Own race={race} result={race.kind === "drift" ? me.points : me.time!} newBest={newBest} standing={standing} score={score} /> : <>
      {score && <p className={styles.score}>{score}</p>}
      {hits && <p className={styles.score}>{hits}</p>}
      {race.evening ? <PackPlaces race={race} own={own} evening={race.evening} /> : <ol className={styles.places} tabIndex={0} aria-label="Places">
        {resultRows(race, own).map(({ grid, place, name, detail, you }) => <li key={grid} className={you ? styles.you : undefined}>
          <span>{place ?? <span aria-hidden="true">-</span>}</span><span className={styles.name}>{you ? "You" : name}</span><span>{detail}</span>
        </li>)}
      </ol>}
    </>}
    <div className={styles.choices}>
      <Choice yes unavailable={!free || !connected} hint={yes} run={raceAgain}>{!connected ? "Reconnecting" : !free ? "Waiting for the others" : race.kind === "drift" && !drifts ? "Race again in the S15" : "Race again"}</Choice>
      <Choice hint={null} run={() => changeRace(race)}>{race.kind === "pack" ? "Change race" : "Change car or route"}</Choice>
      <Choice hint={no} run={control.closeResult}>Keep driving</Choice>
    </div>
  </section>;
}

/** Everything of a race on the driving screen: the invitation, the countdown, the clock and the result. */
export function RaceHud() {
  useRaceKeys();
  const state = useRaceStore(), { race, own, newBest } = state, view = viewOf(state), [yes, no] = useKeyHints();
  const { news: scored, around } = useScoreStore(), car = useGarageStore(({ build }) => build.car), me = ownRacer(state);
  const kind = view === "result" && me?.outcome === "finished" && isScoredKind(race!.kind) ? race!.kind : null;
  const standing = kind && around ? resultStanding({ news: scored, kind, car, result: kind === "time" ? me!.time! : me!.points, ...around }) : null;
  const score = kind && scoreLine(scored, kind);
  // Said once. The seconds are only shown.
  const news = view === "asking" ? `${popupText(race!, 0, true).title}.${yes ? ` Press ${yes} to join, ${no} for not now.` : ""}` : view === "result" ? `${resultTitle(race!, own!, newBest)}${score && scored !== "sending" ? `. ${standing?.line || score}` : ""}${funny(race!) ? `. ${funny(race!)}` : ""}` : "";
  return <>
    <p className="sr-only" role="status">{news}</p>
    {view === "asking" && <Popup race={race!} />}
    {view === "waiting" && <Waiting race={race!} />}
    {view === "racing" && <Racing race={race!} own={own!} />}
    {view === "result" && <Result race={race!} own={own!} newBest={newBest} standing={standing} score={score} />}
  </>;
}
