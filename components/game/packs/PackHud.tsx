"use client";

import { useEffect, useState } from "react";
import { since } from "../multiplayer/serverClock";
import { useRaceStore, viewOf } from "../race/useRaceStore";
import { useGameStore } from "../stores/useGameStore";
import hud from "../ui/SimpleGameHUD.module.css";
import { formatKeyCode, useKeyBindings } from "../stores/useKeyBindings";
import { useTouchLayout } from "../stores/useTouchLayout";
import { placeOf } from "../ui/touchLayout";
import { useTouch } from "../ui/useTouch";
import { ownEffect, ownTailwind, packNow, spendPack } from "./packControl";
import type { PackId } from "./packMessages";
import { PackPicture } from "./PackPicture";
import { ownWarning } from "./packSenses";
import { aimText, newsText, PACK_NAMES, TAILWIND, warningText } from "./packWords";
import { warningKey } from "./warning";
import { packsOf, usePackStore } from "./usePackStore";
import styles from "./PackHud.module.css";

const NEWS_MS = 3000, LOOK_MS = 100;

type Coming = { key: string; pack: PackId; text: string; /** Share of its time that is left. */ left: number };
type Moment = { said: string | null; working: string; coming: Coming | null };

/** What is true for a while only: what is on its way to this driver, the last news about them, and what works on their car. */
function useMoment(): Moment {
  const [moment, setMoment] = useState<Moment>({ said: null, working: "", coming: null });
  useEffect(() => {
    const look = () => {
      const { race, own } = useRaceStore.getState(), view = packsOf(usePackStore.getState().view, race), now = packNow();
      const names = (grid: number) => race?.racers.find(racer => racer.grid === grid)?.name ?? "Somebody";
      const said = own === null ? null : view?.news.filter(({ at }) => since(now, at) < NEWS_MS).map(one => newsText(one, own, names)).findLast(text => text !== null) ?? null;
      const working = [ownEffect(now).turbo > 0 && PACK_NAMES.turbo, ownTailwind() > 0 && TAILWIND].filter(Boolean).join(", ");
      const warning = ownWarning(now), coming = warning && { key: warningKey(warning), pack: warning.pack, text: warningText(warning, names), left: 1 - warning.share };
      setMoment(before => (before.said === said && before.working === working && !coming && !before.coming ? before : { said, working, coming }));
    };
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  return moment;
}

function Slot() {
  const { race, own } = useRaceStore(), view = packsOf(usePackStore(state => state.view), race), { said, working, coming } = useMoment();
  const bound = useKeyBindings(({ bindings }) => formatKeyCode(bindings.usePack));
  const layout = useTouchLayout();
  const touch = useTouch(), controller = useGameStore(state => state.controllerConnected), key = controller ? "RB" : touch ? null : bound;
  const pack = own === null ? null : view?.held[own] ?? null;
  const target = pack && aimText(pack, view!.aim[own!], grid => race!.racers.find(racer => racer.grid === grid)?.name ?? "Somebody");
  return <>
    {pack && <button type="button" key={pack} className={`${hud.packSlot} ${styles.slot}`} style={touch ? placeOf("pack", layout) : undefined} data-right={(touch && (layout.layout?.pack?.x ?? 0) > 0.5) || undefined} aria-label={`Use ${PACK_NAMES[pack]}${target ? `, ${target}` : ""}`}
      // At once, not when the finger lifts. A click without a pointer comes from a screen reader.
      onPointerDown={event => { event.preventDefault(); spendPack(); }} onMouseDown={event => event.preventDefault()} onClick={event => { if (event.detail === 0) spendPack(); }}>
      <PackPicture pack={pack} />
      {key && <kbd className={styles.key}>{key}</kbd>}
      <span className={styles.words}><b>{PACK_NAMES[pack]}</b>{target && <small>{target}</small>}</span>
    </button>}
    <div className={styles.news} data-pack-news>
      {coming && <div className={styles.warning} key={coming.key} data-pack-warning={coming.pack}>
        <PackPicture pack={coming.pack} />
        <b>{coming.text}</b>
        <i style={{ transform: `scaleX(${coming.left.toFixed(3)})` }} />
      </div>}
      {said && <p>{said}</p>}{working && <p className={styles.working}>{working}</p>}
    </div>
    {/* At once, before anything else that is being read. */}
    <p className="sr-only" aria-live="assertive">{coming?.text}</p>
    <p className="sr-only" role="status">{[said, pack && `You have ${PACK_NAMES[pack]}`].filter(Boolean).join(". ")}</p>
  </>;
}

/** The pack in the hand, and what has just happened with packs. Only while driving in a pack race. */
export function PackHud() {
  return useRaceStore(state => state.race?.kind === "pack" && viewOf(state) === "racing") ? <Slot /> : null;
}
