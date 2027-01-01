"use client";

import { useEffect, useState } from "react";
import { rideOf } from "../garage/carClass";
import { useGarageStore } from "../garage/useGarageStore";
import { net, serverClock } from "../multiplayer/connection";
import type { RaceView } from "../multiplayer/raceMessages";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { getActiveGamepad } from "../physics/useGamepad";
import { usePad } from "../ui/usePad";
import { useTouch } from "../ui/useTouch";
import menu from "../ui/menu.module.css";
import { answerInMenu, joinFromMenu } from "./answerInMenu";
import { popupText } from "./raceText";
import { answerRace } from "./raceControl";
import { canTurnOffer, offerIn, turnOffer, useRaceStore, viewOf } from "./useRaceStore";
import styles from "./RaceInvitation.module.css";

const RIGHT_STICK = 11, LEFT_STICK = 10;

function Strip({ race }: { race: RaceView }) {
  const own = rideOf(useGarageStore(state => state.build)), state = useRaceStore(), more = canTurnOffer(state), connected = useRoomStore(({ status }) => status === "joined");
  const [now, setNow] = useState(() => serverClock.now(net.now())), touch = useTouch(), { connected: pad } = usePad();
  const { title, text, join } = popupText(race, now, own, offerIn(state)), [yes, no, other] = pad ? ["R3", "L3", null] : touch ? [null, null, null] : ["J", "N", "K"];
  useEffect(() => {
    const timer = setInterval(() => setNow(serverClock.now(net.now())), 250);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!answerInMenu(event.code, event.target instanceof HTMLInputElement)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    // A stick that is still pressed from the road does not answer.
    let held = true, frame = requestAnimationFrame(poll);
    function poll() {
      frame = requestAnimationFrame(poll);
      const buttons = getActiveGamepad()?.buttons, on = (button: number) => !!buttons?.[button]?.pressed, right = on(RIGHT_STICK), left = on(LEFT_STICK);
      if (!held && (right || left)) answerInMenu(right ? "KeyJ" : "KeyN", false);
      held = right || left;
    }
    window.addEventListener("keydown", press, { capture: true });
    return () => {
      window.removeEventListener("keydown", press, { capture: true });
      cancelAnimationFrame(frame);
    };
  }, []);
  return <section className={`${styles.invitation} ${more ? styles.three : ""}`} aria-label="Invitation to race">
    <div><p className={styles.title} role="status">{title}{more && <span className="sr-only">. {join}</span>}</p><p className={styles.small}>{connected ? text : "Connection lost. Reconnecting."}</p></div>
    <button type="button" data-item className={`${menu.button} ${connected ? menu.primary : styles.off}`} aria-disabled={!connected || undefined} onClick={joinFromMenu}>{yes && connected && <kbd>{yes}</kbd>}{join}</button>
    {more && <button type="button" data-item className={`${menu.button} ${connected ? "" : styles.off}`} aria-disabled={!connected || undefined} onClick={() => connected && turnOffer(1)}>{other && connected && <kbd>{other}</kbd>}Other car</button>}
    <button type="button" data-item className={menu.button} onClick={() => answerRace(false)}>{no && <kbd>{no}</kbd>}Not now</button>
  </section>;
}

/** Someone in the room asks for a race while this player is in a menu. It never takes the focus. */
export function RaceInvitation() {
  const asking = useRaceStore(viewOf) === "asking", race = useRaceStore(state => state.race);
  return asking && race && <Strip key={race.id} race={race} />;
}
