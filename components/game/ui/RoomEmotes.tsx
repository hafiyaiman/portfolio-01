import { Smile } from "lucide-react";
import { useEffect, type CSSProperties } from "react";
import { preload } from "react-dom";
import { EMOTES, EMOTE_IDS } from "../multiplayer/emotes";
import { useRoomStore, type RoomEmote } from "../multiplayer/useRoomStore";
import { useCrash } from "../physics/crashJokes";
import { useRadioStore } from "../radio/useRadioStore";
import { useRaceStore, viewOf } from "../race/useRaceStore";
import { useGameStore } from "../stores/useGameStore";
import { closeEmoteWheel, confirmEmote, openEmoteWheel, useEmoteWheel } from "./emoteWheel";
import { EMOTE_SHEETS, EmoteIcon } from "./EmoteIcon";
import styles from "./RoomEmotes.module.css";

const WHEEL_ID = "room-emote-wheel";

function useEmotesAvailable() {
  const enabled = useRoomStore(room => room.emotes && room.status === "joined");
  const race = useRaceStore(viewOf), crashed = useCrash(state => state.joke !== null);
  const loading = useGameStore(state => state.loading);
  return enabled && !loading && !crashed && race !== "asking" && race !== "result";
}

export function EmoteButton() {
  const available = useEmotesAvailable(), open = useEmoteWheel(state => state.open);
  if (!available) return null;
  return <button className={styles.trigger} type="button" aria-expanded={open} aria-controls={WHEEL_ID}
    title="Emotes (R3 on controller)"
    onMouseDown={event => event.preventDefault()} onClick={open ? closeEmoteWheel : openEmoteWheel}>
    <Smile size={17} aria-hidden="true" /> Emotes
  </button>;
}

export function RoomEmotes() {
  const available = useEmotesAvailable(), radioOpen = useRadioStore(state => state.dial);
  const enabled = useRoomStore(room => room.emotes);
  const cooling = useRoomStore(room => room.nextEmote > 0);
  const controller = useGameStore(state => state.controllerConnected);
  const open = useEmoteWheel(state => state.open) && available && !radioOpen;
  const choice = useEmoteWheel(state => state.choice);
  const latest = useRoomStore(room => Object.values(room.carEmotes).reduce<RoomEmote | undefined>(
    (last, emote) => emote && (!last || emote.sequence > last.sequence) ? emote : last, undefined));
  if (enabled) for (const sheet of EMOTE_SHEETS) preload(sheet, { as: "image" });

  useEffect(() => closeEmoteWheel, []);
  useEffect(() => { if (!available || radioOpen) closeEmoteWheel(); }, [available, radioOpen]);
  useEffect(() => {
    if (!open) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeEmoteWheel();
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [open]);

  return <>
    <p className="sr-only" role="status">{latest && `${latest.name}: ${EMOTES[latest.id].label}`}</p>
    {open && <>
      <div className={styles.veil} onClick={closeEmoteWheel} aria-hidden="true" />
      <div className={styles.wheel} id={WHEEL_ID} role="group" aria-label="Race emotes"
        style={{ "--count": EMOTE_IDS.length } as CSSProperties}>
        {EMOTE_IDS.map((id, index) => <button key={id} className={styles.option} type="button"
          aria-label={EMOTES[id].label} aria-pressed={id === choice} aria-disabled={cooling}
          style={{ "--turn": `${index / EMOTE_IDS.length}turn`, "--emote-color": EMOTES[id].color } as CSSProperties}
          onMouseDown={event => event.preventDefault()}
          onPointerEnter={() => useEmoteWheel.setState({ choice: id })}
          onFocus={() => useEmoteWheel.setState({ choice: id })}
          onClick={() => confirmEmote(id)}>
          <EmoteIcon id={id} />
        </button>)}
        <div className={styles.wheelCenter} aria-hidden="true">
          <b>{choice ? EMOTES[choice].label : "Pick an emote"}</b>
          <small>{cooling ? "Wait a moment" : controller ? "Right stick · A / ✕ send" : "Click an emote to send"}</small>
        </div>
      </div>
    </>}
  </>;
}
