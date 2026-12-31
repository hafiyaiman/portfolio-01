"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AwasAbout, AwasResults } from "../awas/AwasResults";
import { useAwasBoard } from "../awas/awasScores";
import { CARS } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import type { Road } from "../multiplayer/raceMessages";
import { RACE_ROUTES, ROUTE_IDS, wayOf } from "../multiplayer/raceRoutes";
import { listedKind, openRace, shownCar, useRaceChoice } from "../race/raceChoice";
import { formatPoints, formatTime } from "../race/raceText";
import { chooseRoute, startable, useRaceStore } from "../race/useRaceStore";
import { MenuScreen } from "../ui/MenuScreen";
import { openScreen, useMenu } from "../ui/menuStore";
import { Switch } from "../ui/Switch";
import menu from "../ui/menu.module.css";
import layout from "../ui/MenuLayout.module.css";
import { boardEmpty, boardMessage, boardView, gapText, standingText, type BoardPlace } from "./boardView";
import { loadScores, showMe } from "./scores";
import { showName } from "./scoreText";
import { useScoreStore } from "./useScoreStore";
import styles from "./LeaderboardScreen.module.css";

const KINDS = [{ id: "time", label: "Time" }, { id: "drift", label: "Drift" }, { id: "awas", label: "AWAS" }] as const;
const ROADS = [{ id: "dry", label: "Dry" }, { id: "wet", label: "Wet" }] as const;
const PLACES = [{ id: "global", label: "Global" }, { id: "room", label: "Room" }] as const;

/** The best results of one route. The left side chooses, the right side shows. */
export function LeaderboardScreen({ onBack }: { onBack: () => void }) {
  const choice = useRaceChoice(), kind = listedKind(choice.kind), route = useRaceStore(state => state.route), free = useRaceStore(startable);
  const own = useGarageStore(state => state.build.car), fromRace = useMenu(({ stack }) => stack.includes("race")), thisCar = fromRace ? shownCar({ kind: "time", car: choice.car }) : own;
  const roomCode = useRoomStore(({ status, code }) => (inRoom(status) ? code : null)), { status, lists, perCar, roads } = useScoreStore();
  // From a summons it opens at the cameras. They are no race, so the choice of the Race screen stays as it is.
  const [awas, setAwas] = useState(() => useAwasBoard.getState().wanted);
  useEffect(() => { useAwasBoard.setState({ wanted: false }); }, []);
  const [chosen, setPlace] = useState<BoardPlace>("global"), [oneCar, setOneCar] = useState(false), [all, setAll] = useState(false), [notice, setNotice] = useState("");
  // It opens on the road chosen on the Race screen, or that of the race just driven.
  const [wanted, setRoad] = useState<Road>(() => { const { race } = useRaceStore.getState(); return fromRace ? choice.road : race?.phase === "finished" ? race.road : "dry"; }), road = roads === false ? "dry" : wanted;
  // An older server knows no lists of one car, and answers with everyone.
  const place = roomCode ? chosen : "global", cars = kind === "time" && perCar, car = cars && oneCar ? thisCar : null;
  useEffect(() => { loadScores(roomCode, route, car ?? undefined, road); }, [roomCode, route, car, road]);

  const now = { status, lists, place, kind, car, road }, list = lists?.[place]?.[kind], message = boardMessage(now), empty = boardEmpty(now), trouble = status === "failed" || status === "daily";
  const rows = list && !trouble ? boardView(list, all) : [], named = rows.filter(row => row !== "gap"), more = !!list && (list.of ?? list.rows.length) > boardView(list, false).filter(row => row !== "gap").length;
  const turnRoute = (by: 1 | -1) => { setAll(false); chooseRoute(ROUTE_IDS[(ROUTE_IDS.indexOf(route) + by + ROUTE_IDS.length) % ROUTE_IDS.length]); };
  const show = async () => setNotice(await showMe(!lists?.shown) ? "" : "Nothing has changed. Check your connection, or finish a race first.");
  return <MenuScreen split title="Leaderboard" onBack={onBack}>
    <div className={styles.board}>
      <section className={`${layout.panel} ${styles.choose}`} aria-labelledby="board-filters">
        <h2 id="board-filters">Event filters</h2>
        {!awas && <div data-stepper className={styles.route}>
          <button type="button" data-turn="-1" aria-label="Previous route" onClick={() => turnRoute(-1)}><ChevronLeft size={20} aria-hidden="true" /></button>
          <button type="button" data-item data-first className={styles.name} aria-label={`Route: ${RACE_ROUTES[route].label}`} onClick={() => turnRoute(1)}>{RACE_ROUTES[route].label}</button>
          <button type="button" data-turn="1" aria-label="Next route" onClick={() => turnRoute(1)}><ChevronRight size={20} aria-hidden="true" /></button>
        </div>}
        <Switch label="Event" options={KINDS} at={awas ? "awas" : kind} choose={id => { setAll(false); setAwas(id === "awas"); if (id !== "awas") useRaceChoice.setState({ kind: id }); }} />
        {awas && <AwasAbout />}
        {!awas && roads && <Switch label="Road" options={ROADS} at={road} choose={road => { setAll(false); setRoad(road); }} />}
        {!awas && cars && <Switch label="Cars" options={[{ id: "all", label: "All cars" }, { id: "one", label: CARS[thisCar].short }]} at={car ? "one" : "all"} choose={id => { setAll(false); setOneCar(id === "one"); }} />}
        {!awas && roomCode && <Switch label="Drivers" options={PLACES} at={place} choose={id => { setAll(false); setPlace(id); }} />}
      </section>
      {awas ? <AwasResults /> : <section className={`${layout.panel} ${styles.results}`} aria-labelledby="board-results">
        <h2 id="board-results">Standings</h2>
        <p className="sr-only" role="status">{message || empty || `${RACE_ROUTES[route].label}, from ${wayOf(route)}${road === "wet" ? ", wet road" : ""}. ${list ? standingText(list, kind) : ""}`}</p>
        {(message || empty) && <p className={message ? styles.message : styles.empty} aria-hidden="true">{message || empty}</p>}
        {rows.length > 0 && <ol className={styles.list} aria-label={`${RACE_ROUTES[route].label}, ${road === "wet" ? "wet road, " : ""}${kind === "time" ? "best times" : "most drift points"}`} data-scroll={all || undefined} data-item={all || undefined} tabIndex={all ? 0 : undefined}>
          {rows.map((row, i) => row === "gap" ? <li key="gap" className={styles.gap} aria-hidden="true">...</li> : <li key={row.place} value={row.place} className={row.you ? styles.own : undefined} aria-current={row.you || undefined}>
            <span className={styles.place}>{row.place}</span>
            <span className={styles.driver}>{row.you ? "You" : showName(row, named)}</span>
            {/* Drift points are only for the S15. */}
            <span className={styles.car}>{kind === "time" && CARS[row.car].short}</span>
            <span className={styles.result}>{kind === "time" ? formatTime(row.result) : formatPoints(row.result)}</span>
            <span className={styles.behind}>{gapText(kind, row, i ? (rows[i - 1] === "gap" ? undefined : rows[i - 1] as typeof row) : undefined)}</span>
          </li>)}
        </ol>}
        <div className={styles.under}>
          {list && !trouble && standingText(list, kind) && <p>{standingText(list, kind)}</p>}
          {more && !trouble && <button type="button" data-item className={menu.link} onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all"}</button>}
          {trouble && <button type="button" data-item className={menu.button} onClick={() => loadScores(roomCode, route, car ?? undefined, road)}>Try again</button>}
          {empty && free && <button type="button" data-item className={`${menu.button} ${menu.primary}`} onClick={() => { if (!fromRace) openRace({ kind, road }); else { useRaceChoice.setState({ kind, road }); openScreen("race"); } }}>Race</button>}
          {place === "global" && lists && !trouble && <button type="button" data-item className={menu.link} aria-pressed={lists.shown} onClick={show}>Show my results: {lists.shown ? "On" : "Off"}</button>}
        </div>
        {notice && <p className={styles.notice} role="status">{notice}</p>}
      </section>}
    </div>
  </MenuScreen>;
}
