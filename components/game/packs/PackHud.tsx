"use client";

import { useEffect, useState } from "react";
import { since } from "../multiplayer/serverClock";
import { useRaceStore, viewOf } from "../race/useRaceStore";
import { useGameStore } from "../stores/useGameStore";
import hud from "../ui/SimpleGameHUD.module.css";
import { useTouch } from "../ui/useTouch";
import { ownEffect, ownTailwind, packNow, spendPack } from "./packControl";
import { PackPicture } from "./PackPicture";
import { aimText, newsText, PACK_NAMES, TAILWIND } from "./packWords";
import { packsOf, usePackStore } from "./usePackStore";
import styles from "./PackHud.module.css";

const NEWS_MS = 3000, LOOK_MS = 150;

/** What is true for a while only: the last news about this driver, and what works on their car. */
function useMoment(): { said: string | null; working: string } {
  const [moment, setMoment] = useState({ said: null as string | null, working: "" });
  useEffect(() => {
    const look = () => {
      const { race, own } = useRaceStore.getState(), view = packsOf(usePackStore.getState().view, race), now = packNow();
      const names = (grid: number) => race?.racers.find(racer => racer.grid === grid)?.name ?? "Somebody";
      const said = own === null ? null : view?.news.filter(({ at }) => since(now, at) < NEWS_MS).map(one => newsText(one, own, names)).findLast(text => text !== null) ?? null;
      const working = [ownEffect(now).turbo > 0 && PACK_NAMES.turbo, ownTailwind() > 0 && TAILWIND].filter(Boolean).join(", ");
      setMoment(before => (before.said === said && before.working === working ? before : { said, working }));
    };
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  return moment;
}

function Slot() {
  const { race, own } = useRaceStore(), view = packsOf(usePackStore(state => state.view), race), { said, working } = useMoment();
  const touch = useTouch(), controller = useGameStore(state => state.controllerConnected), key = controller ? "RB" : touch ? null : "G";
  const pack = own === null ? null : view?.held[own] ?? null;
  const target = pack && aimText(pack, view!.aim[own!], grid => race!.racers.find(racer => racer.grid === grid)?.name ?? "Somebody");
  return <>
    {pack && <button type="button" key={pack} className={`${hud.packSlot} ${styles.slot}`} aria-label={`Use ${PACK_NAMES[pack]}${target ? `, ${target}` : ""}`}
      // At once, not when the finger lifts. A click without a pointer comes from a screen reader.
      onPointerDown={event => { event.preventDefault(); spendPack(); }} onMouseDown={event => event.preventDefault()} onClick={event => { if (event.detail === 0) spendPack(); }}>
      <PackPicture pack={pack} />
      {key && <kbd className={styles.key}>{key}</kbd>}
      <span className={styles.words}><b>{PACK_NAMES[pack]}</b>{target && <small>{target}</small>}</span>
    </button>}
    <div className={styles.news} data-pack-news>{said && <p>{said}</p>}{working && <p className={styles.working}>{working}</p>}</div>
    <p className="sr-only" role="status">{[said, pack && `You have ${PACK_NAMES[pack]}`].filter(Boolean).join(". ")}</p>
  </>;
}

/** The pack in the hand, and what has just happened with packs. Only while driving in a pack race. */
export function PackHud() {
  return useRaceStore(state => state.race?.kind === "pack" && viewOf(state) === "racing") ? <Slot /> : null;
}
