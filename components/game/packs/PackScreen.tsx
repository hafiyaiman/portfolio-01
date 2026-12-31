"use client";

import { useState } from "react";
import { CloudRain, Package, Play, Sun, Users } from "lucide-react";
import { CARS } from "../garage/cars";
import { LOOP_METRES, RACE_ROUTES } from "../multiplayer/raceRoutes";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { LazyRouteMap } from "../race/LazyRouteMap";
import { startChosen, turnCar, useRaceChoice } from "../race/raceChoice";
import { EVENTS } from "../race/raceText";
import { startable, useRaceStore } from "../race/useRaceStore";
import { MenuScreen } from "../ui/MenuScreen";
import { RowList } from "../ui/RowList";
import { hostRace } from "../ui/stage";
import { Switch } from "../ui/Switch";
import menu from "../ui/menu.module.css";
import race from "../race/RaceScreen.module.css";
import { PACK_IDS } from "./packMessages";
import { PackPicture } from "./PackPicture";
import { PACK_HELP, PACK_NAMES } from "./packWords";
import styles from "./PackScreen.module.css";

const ROADS = [{ id: "dry", label: "Dry road", icon: Sun }, { id: "wet", label: "Wet road", icon: CloudRain }] as const;

/** Chooses the road and the car for Kelam Kabut, and tells what each pack does. */
export function PackScreen({ onBack }: { onBack: () => void }) {
  const choice = useRaceChoice(), { road, car } = choice, free = useRaceStore(startable);
  const room = useRoomStore(({ status }) => inRoom(status));
  const [notice, setNotice] = useState("");
  const start = () => {
    if (!free) return;
    if (startChosen({ ...choice, kind: "pack" }, "loop") === "offline") setNotice("Not connected to the room yet. Try again in a moment.");
  };
  return <MenuScreen split title={EVENTS.pack} context="Fun Play" raceRoad={road} onBack={onBack}
    about={<><Package size={15} aria-hidden="true" /> One lap for fun. It counts on no leaderboard</>}>
    <div className={race.race}>
      <div className={race.choose}>
        <section className={race.panel} aria-labelledby="pack-road">
          <h2 id="pack-road">Road</h2>
          <div className={race.switches}>
            <Switch label="Road" options={ROADS} at={road} choose={road => useRaceChoice.setState({ road })} />
          </div>
        </section>
        <section className={race.panel} aria-labelledby="pack-car">
          <h2 id="pack-car">Car</h2>
          <RowList aside label="Car" rows={[{ label: "Car", value: `${CARS[car].maker} ${CARS[car].name}`, help: "", isCycler: true, run: () => turnCar(1), next: () => turnCar(1), prev: () => turnCar(-1) }]} />
          <p className={race.facts}>
            <strong>{(LOOP_METRES / 1000).toFixed(1)} km</strong> {RACE_ROUTES.loop.way}
            <span>Every car is equally fast.{!room && " Alone you practise, with a straw dummy ahead to hit."}</span>
          </p>
        </section>
        <section className={`${race.panel} ${race.routePanel} ${styles.map}`} aria-labelledby="pack-map">
          <h2 id="pack-map">Route map <strong>{RACE_ROUTES.loop.label}</strong></h2>
          <LazyRouteMap route="loop" />
        </section>
      </div>
      <section className={`${race.panel} ${race.leaderboard} ${styles.guide}`} aria-labelledby="pack-guide">
        <header>
          <Package size={23} aria-hidden="true" />
          <div>
            <h2 id="pack-guide">Packs</h2>
            <p>Grab them on the road. Use them on your friends.</p>
          </div>
        </header>
        <ul className={styles.packs}>
          {PACK_IDS.map(pack => <li key={pack}><PackPicture pack={pack} /><p><strong>{PACK_NAMES[pack]}</strong> {PACK_HELP[pack]}</p></li>)}
        </ul>
      </section>
      <div className={race.go}>
        {!room && <button type="button" data-item data-first className={`${menu.button} ${menu.primary}`} onClick={hostRace}><Users size={16} aria-hidden="true" /> Race with friends</button>}
        <button type="button" data-item data-first={room || undefined} className={`${menu.button} ${!free ? race.off : room ? menu.primary : ""}`} aria-disabled={!free || undefined} onClick={start}><Play size={16} fill="currentColor" aria-hidden="true" /> {!free ? "Wait for the race to end" : room ? "Start race" : "Practise alone"}</button>
        {(room || notice) && <p className={race.facts} role="status">{notice ? <span className={race.notice}>{notice}</span> : "Your friends are asked to join."}</p>}
      </div>
    </div>
  </MenuScreen>;
}
