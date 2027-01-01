"use client";

import { useEffect, useState } from "react";
import { CloudRain, Gauge, Play, Sun, Timer, Trophy } from "lucide-react";
import { CLASSES, classOf, rideOf, rideText, type CarClass } from "../garage/carClass";
import { CARS, setupIn } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { inRoom, knowsClasses, useRoomStore } from "../multiplayer/useRoomStore";
import { lengthOf, RACE_ROUTES, ROUTE_IDS, type RouteId } from "../multiplayer/raceRoutes";
import type { Road } from "../multiplayer/raceMessages";
import type { ListReply } from "../multiplayer/scoreMessages";
import { fetchList } from "../scores/scores";
import { showName } from "../scores/scoreText";
import { MenuScreen } from "../ui/MenuScreen";
import { openScreen } from "../ui/menuStore";
import { RowList } from "../ui/RowList";
import { Switch } from "../ui/Switch";
import menu from "../ui/menu.module.css";
import { LazyRouteMap } from "./LazyRouteMap";
import { readBests } from "./bests";
import { chooseClass, listedKind, setupsShown, shownClass, shownRide, startChosen, turnCar, turnSetup, useRaceChoice } from "./raceChoice";
import { EVENTS, formatPoints, formatTime } from "./raceText";
import { chooseRoute, startable, useRaceStore } from "./useRaceStore";
import styles from "./RaceScreen.module.css";

const KINDS = [{ id: "time", label: EVENTS.time, icon: Timer }, { id: "drift", label: EVENTS.drift, icon: Gauge }] as const;

const ROADS = [{ id: "dry", label: "Dry road", icon: Sun }, { id: "wet", label: "Wet road", icon: CloudRain }] as const;

const CLASS_CHOICES = [null, ...CLASSES] as const;

/** Chooses the event, the route, the class and the car. Nothing counts before Start race. */
export function RaceScreen({ onBack }: { onBack: () => void }) {
  const chosen = useRaceChoice(), choice = { ...chosen, kind: listedKind(chosen.kind) }, { kind, road } = choice;
  const route = useRaceStore(state => state.route), free = useRaceStore(startable);
  const room = useRoomStore(({ status, code }) => inRoom(status) ? code : null);
  const classes = useRoomStore(knowsClasses) && kind === "time", cls = shownClass(choice), ride = shownRide(choice), { car, setup } = ride;
  const own = rideOf(useGarageStore(state => state.build));
  const [notice, setNotice] = useState("");
  const [scope, setScope] = useState<"global" | "room">("global");
  const [scores, setScores] = useState<{ route: RouteId; road: Road; cls: CarClass | null; room: string | null; lists: ListReply | null } | null>(null);
  useEffect(() => {
    let gone = false;
    // Turning through the routes asks only for the one it stops at.
    const timer = setTimeout(async () => {
      const lists = await fetchList(room, route, undefined, road, cls);
      if (!gone) setScores({ route, road, cls, room, lists });
    }, 300);
    return () => { gone = true; clearTimeout(timer); };
  }, [route, road, cls, room]);

  const inWords = (result: number) => (kind === "time" ? formatTime(result) : formatPoints(result));
  const current = scores?.route === route && scores.road === road && scores.cls === cls && scores.room === room ? scores : null;
  const board = room ? scope : "global";
  const list = current?.lists?.[board]?.[kind], record = current?.lists?.global[kind].rows[0];
  const best = readBests(car, route, road, cls ? setup : undefined)[kind];
  const { maker, name, short, engine, drive } = CARS[car], { name: setupName } = setupIn(ride), setups = setupsShown(choice);
  // In a class the best is that of the setup, because the car can stand in two.
  const ofBest = cls ? `${short} ${setupName}` : short;
  const leaders = list?.rows.slice(0, 5) ?? [];
  const leadersAndPlayer = list?.own && !leaders.some(row => row.place === list.own?.place)
    ? [...leaders, list.own]
    : leaders;
  const turnRoute = (by: 1 | -1) => { setNotice(""); chooseRoute(ROUTE_IDS[(ROUTE_IDS.indexOf(route) + by + ROUTE_IDS.length) % ROUTE_IDS.length]); };
  const turnClass = (by: 1 | -1) => chooseClass(CLASS_CHOICES[(CLASS_CHOICES.indexOf(cls) + by + CLASS_CHOICES.length) % CLASS_CHOICES.length]);
  const fixed = (label: string, note: string) => ({ label, note, unavailable: true, help: "", run: () => {} });
  const turning = (label: string, value: string, help: string, turn: (by: 1 | -1) => void) => ({ label, value, help, isCycler: true, run: () => turn(1), next: () => turn(1), prev: () => turn(-1) });
  const start = () => {
    if (!free) return;
    if (startChosen(choice, route) === "offline") setNotice("Not connected to the room yet. Try again in a moment.");
  };
  return <MenuScreen split title="Race" context="Race event setup" raceRoad={road}
    about={<><Timer size={15} aria-hidden="true" /> {best === undefined ? `No personal best in the ${ofBest} yet` : `Your best here in the ${ofBest} · ${inWords(best)}`}</>}
    onBack={onBack}>
    <div className={`${styles.race} ${styles.event}`}>
      <div className={styles.choose}>
        <section className={styles.panel} aria-labelledby="race-conditions">
          <h2 id="race-conditions">Race mode and conditions</h2>
          <div className={styles.switches}>
            <Switch label="Event" options={KINDS} at={kind} choose={kind => useRaceChoice.setState({ kind })} />
            <Switch label="Road" options={ROADS} at={road} choose={road => useRaceChoice.setState({ road })} />
          </div>
        </section>
        <section className={styles.panel} aria-labelledby="race-selection">
          <h2 id="race-selection">Route and car selector</h2>
          <RowList aside label="Route and car" rows={[
            turning("Route", RACE_ROUTES[route].label, "", turnRoute),
            ...(classes ? [turning("Class", cls ? `Class ${cls}` : "Open to all", "", turnClass)] : []),
            kind === "drift" ? fixed("Car", name) : turning("Car", `${maker} ${name}${classes ? ` · ${rideText(ride)}` : ""}`, "", turnCar),
            setups.length > 1 ? turning("Setup", setupName, "", turnSetup) : fixed("Setup", setupName),
          ]} />
          <p className={styles.facts} role="status">
            <strong>{(lengthOf(route) / 1000).toFixed(1)} km</strong> {RACE_ROUTES[route].way}
            {kind === "drift" && <span>Only the S15 scores drift points.</span>}
            {cls && classOf(own) !== cls && <span>Your {CARS[own.car].short} {setupIn(own).name} is class {classOf(own)}.</span>}
          </p>
          <p className={styles.specs}><span>{engine.name}</span><span>{{ "Front-wheel drive": "FWD", "Rear-wheel drive": "RWD", "Four-wheel drive": "4WD" }[drive]}</span></p>
        </section>
        <section className={`${styles.panel} ${styles.routePanel}`} aria-labelledby="race-map">
          <h2 id="race-map">Route map <strong>{RACE_ROUTES[route].label}</strong>{record && <small>Record {inWords(record.result)}</small>}</h2>
          <LazyRouteMap route={route} />
        </section>
      </div>
      <section className={`${styles.panel} ${styles.leaderboard}`} aria-labelledby="race-leaders">
        <header>
          <Trophy size={23} aria-hidden="true" />
          <div>
            <h2 id="race-leaders">{board === "room" ? "Room leaderboard" : "Global leaderboard"}</h2>
            <p>{EVENTS[kind]}{cls && `, class ${cls}`} · {RACE_ROUTES[route].label}</p>
          </div>
        </header>
        <div className={styles.scope} role="group" aria-label="Leaderboard scope">
          <button type="button" data-item aria-pressed={board === "global"} onClick={() => setScope("global")}>Global</button>
          <button type="button" data-item aria-pressed={board === "room"} aria-disabled={!room || undefined} onClick={() => room && setScope("room")}>Room</button>
        </div>
        {leadersAndPlayer.length > 0 ? <ol className={styles.leaders}>
          {leadersAndPlayer.map(row => <li key={row.place} value={row.place} className={row.you ? styles.own : undefined}>
            <span>#{row.place}</span>
            <span title={showName(row, list?.rows ?? [])}>{row.you ? "You" : showName(row, list?.rows ?? [])}</span>
            <strong>{inWords(row.result)}</strong>
            <small>{CARS[row.car].short}</small>
          </li>)}
        </ol> : <div className={styles.empty} role="status">
          <p>{!current ? "Loading results…" : list ? "No results for this event yet." : "Online standings are unavailable."}</p>
          {best !== undefined && <p>Your local best <strong>{inWords(best)}</strong></p>}
        </div>}
      </section>
      <div className={styles.go}>
        <button type="button" data-item data-first className={`${menu.button} ${free ? menu.primary : styles.off}`} aria-disabled={!free || undefined} onClick={start}><Play size={16} fill="currentColor" aria-hidden="true" /> {free ? "Start race" : "Wait for the race to end"}</button>
        <button type="button" data-item className={menu.button} onClick={() => openScreen("leaderboard")}><Trophy size={17} aria-hidden="true" /> Leaderboard details</button>
        {(room || notice) && <p className={styles.facts} role="status">{notice ? <span className={styles.notice}>{notice}</span> : "Your friends are asked to join."}</p>}
      </div>
    </div>
  </MenuScreen>;
}
