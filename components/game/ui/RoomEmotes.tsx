import { Smile } from "lucide-react";
import { useId, useRef, useState, type CSSProperties } from "react";
import { preload } from "react-dom";
import { sendEmote } from "../multiplayer/connection";
import { EMOTES, type EmoteId } from "../multiplayer/emotes";
import { useRoomStore } from "../multiplayer/useRoomStore";
import { EMOTE_SHEETS, EmoteBurst, EmoteIcon } from "./EmoteIcon";
import styles from "./RoomEmotes.module.css";

const ids = Object.keys(EMOTES) as EmoteId[];
const tint = (color: string) => ({ "--emote-color": color }) as CSSProperties;

export function RoomEmotes() {
  const enabled = useRoomStore(room => room.emotes);
  return enabled ? <EmotePicker /> : null;
}

function EmotePicker() {
  for (const sheet of EMOTE_SHEETS) preload(sheet, { as: "image" });
  const emote = useRoomStore(room => room.emote);
  const cooling = useRoomStore(room => room.nextEmote > 0);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const button = useRef<HTMLButtonElement>(null);
  const sticker = emote && EMOTES[emote.id];

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return <div onKeyDown={event => {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={button} className={styles.trigger} type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}>
      <Smile size={17} aria-hidden="true" />
      Emotes
    </button>
    <div className={styles.panel} id={panel} role="group" aria-label="Race emotes" hidden={!open}>
      {ids.map(id => {
        const { label, color } = EMOTES[id];
        return <button key={id} className={styles.option} style={tint(color)} type="button" aria-disabled={cooling}
          onClick={() => { if (!cooling && sendEmote(id)) close(); }}>
          <span className={styles.tile}><EmoteIcon id={id} /></span>
          {label}
        </button>;
      })}
      {cooling && <small className={styles.cooldown} role="status">Wait a moment to send another emote.</small>}
    </div>
    <div className={styles.announcement} role="status" aria-atomic="true">
      {emote && sticker && <div key={emote.sequence} className={styles.sticker} style={tint(sticker.color)}>
        <b className={styles.callout}>{sticker.label}</b>
        <span className={styles.character}>
          <EmoteBurst id={emote.id} />
          <EmoteIcon id={emote.id} />
        </span>
        <small className={styles.sender}>{emote.name}</small>
      </div>}
    </div>
  </div>;
}
