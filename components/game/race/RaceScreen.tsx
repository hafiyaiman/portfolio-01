"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { CARS } from "../garage/cars";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { lengthOf, LOOP_METRES, RACE_ROUTES, ROUTE_IDS, type RaceRouteId, type RouteId } from "../multiplayer/raceRoutes";
import { isScoredKind, type Road } from "../multiplayer/raceMessages";
import type { ScoreLists } from "../multiplayer/scoreMessages";
import { fetchList } from "../scores/scores";
import { showName } from "../scores/scoreText";
import { MenuScreen } from "../ui/MenuScreen";
import { openScreen } from "../ui/menuStore";
import { RowList } from "../ui/RowList";
import { Switch } from "../ui/Switch";
import menu from "../ui/menu.module.css";
import { readBests } from "./bests";
import { shownCar, startChosen, turnCar, useRaceChoice } from "./raceChoice";
import { EVENTS, formatPoints, formatTime } from "./raceText";
import { chooseRoute, startable, useRaceStore } from "./useRaceStore";
import styles from "./RaceScreen.module.css";

const KINDS = [{ id: "time", label: EVENTS.time }, { id: "drift", label: EVENTS.drift }, { id: "pack", label: EVENTS.pack }] as const;

const ROADS = [{ id: "dry", label: "Dry road" }, { id: "wet", label: "Wet road" }] as const;

const NoMap = () => <div className={styles.map} />;
/** The points of the road stay out of the first page load. A race can be chosen before they are there, and without them. */
const RouteMap = dynamic<{ route: RaceRouteId }>(() => import("./RouteMap").then(({ RouteMap }) => RouteMap, () => NoMap), { ssr: false, loading: NoMap });

/** Chooses the event, the route and the car. Nothing counts before Start race. */
export function RaceScreen({ onBack }: { onBack: () => void }) {
  const choice = useRaceChoice(), { kind, road } = choice, car = shownCar(choice), pack = kind === "pack";
  const route = useRaceStore(state => state.route), free = useRaceStore(startable), together = useRoomStore(({ status }) => inRoom(status));
  const [notice, setNotice] = useState(""), [fastest, setFastest] = useState<{ route: RouteId; road: Road; lists: ScoreLists } | null>(null);
  useEffect(() => {
    if (pack) return;
    let gone = false;
    // Turning through the routes asks only for the one it stops at.
    const timer = setTimeout(async () => {
      const answer = await fetchList(null, route, undefined, road);
      if (!gone && answer) setFastest({ route, road, lists: answer.global });
    }, 300);
    return () => { gone = true; clearTimeout(timer); };
  }, [pack, route, road]);

  const inWords = (result: number) => (kind === "time" ? formatTime(result) : formatPoints(result));
  const rows = fastest?.route === route && fastest.road === road && isScoredKind(kind) ? fastest.lists[kind].rows : [], best = isScoredKind(kind) ? readBests(car, route, road)[kind] : undefined;
  const turnRoute = (by: 1 | -1) => { setNotice(""); chooseRoute(ROUTE_IDS[(ROUTE_IDS.indexOf(route) + by + ROUTE_IDS.length) % ROUTE_IDS.length]); };
  const turning = (label: string, value: string, help: string, turn: (by: 1 | -1) => void) => ({ label, value, help, isCycler: true, run: () => turn(1), next: () => turn(1), prev: () => turn(-1) });
  const start = () => {
    if (!free) return;
    if (startChosen(choice, route) === "offline") setNotice("Not connected to the room yet. Try again in a moment.");
  };
  return <MenuScreen size="wide" title="Race" about={pack ? "One lap for fun. It counts on no leaderboard" : best === undefined ? `No result of yours here in the ${CARS[car].short} yet` : `Your best here in the ${CARS[car].short}: ${inWords(best)}`} onBack={onBack}>
    <div className={styles.race}>
      <div className={styles.choose}>
        <div className={styles.switches}>
          <Switch label="Event" options={KINDS} at={kind} choose={kind => useRaceChoice.setState({ kind })} />
          <Switch label="Road" options={ROADS} at={road} choose={road => useRaceChoice.setState({ road })} />
        </div>
        <RowList aside label={pack ? "Car" : "Route and car"} rows={[
          ...(pack ? [] : [turning("Route", RACE_ROUTES[route].label, "", turnRoute)]),
          kind === "drift" ? { label: "Car", note: CARS.s15.name, unavailable: true, help: "", run: () => {} } : turning("Car", CARS[car].name, "", turnCar),
        ]} />
        <div className={styles.facts} role="status">
          {pack ? <>
            <p>{RACE_ROUTES.loop.way}, {(LOOP_METRES / 1000).toFixed(1)} km. Every car is equally fast.</p>
            {!together && <p>Alone this is practice.</p>}
          </> : <p>{RACE_ROUTES[route].way}, {(lengthOf(route) / 1000).toFixed(1)} km.{rows[0] && ` ${kind === "time" ? "Fastest" : "Most points"}: ${showName(rows[0], rows)}, ${inWords(rows[0].result)}.`}</p>}
          {kind === "drift" && <p>Only the S15 scores drift points.</p>}
          {together && <p>Your friends are asked to join.</p>}
          {notice && <p className={styles.notice}>{notice}</p>}
        </div>
        <div className={styles.go}>
          <button type="button" data-item data-first className={`${menu.button} ${free ? menu.primary : styles.off}`} aria-disabled={!free || undefined} onClick={start}>{free ? "Start race" : "Wait for the race to end"}</button>
          <button type="button" data-item className={menu.button} onClick={() => openScreen("leaderboard")}>Leaderboard</button>
        </div>
      </div>
      <RouteMap route={pack ? "loop" : route} />
    </div>
  </MenuScreen>;
}
