import type { CSSProperties } from "react";
import type { EmoteId } from "../multiplayer/emotes";
import styles from "./RoomEmotes.module.css";

export const EMOTE_SHEETS = ["/emotes/pit-crew-ready.webp", "/emotes/pit-crew-action.webp", "/emotes/pit-crew-follow.webp"] as const;

// Left to right, top to bottom in both transparent character sheets.
const cells: Record<EmoteId, string> = {
  steady: "0% 0%",
  fuyoh: "25% 0%",
  understeer: "50% 0%",
  pothole: "75% 0%",
  tarik: "100% 0%",
  toll: "0% 100%",
  rain: "25% 100%",
  fog: "50% 100%",
  rematch: "75% 100%",
  finish: "100% 100%",
};

export function EmoteIcon({ id }: { id: EmoteId }) {
  const style = { "--sprite-cell": cells[id] } as CSSProperties;
  return <span className={styles.art} style={style} aria-hidden="true">
    {EMOTE_SHEETS.map((sheet, pose) => <span key={sheet} className={styles.pose} data-pose={pose}
      style={{ backgroundImage: `url("${sheet}")` }} />)}
  </span>;
}

export function EmoteBurst({ id }: { id: EmoteId }) {
  return <svg className={styles.burst} viewBox="0 0 160 154" aria-hidden="true" focusable="false">
    {id === "tarik" || id === "fog" ? (
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M22 89c-13-10 10-14 3-24M134 95c-10-9 9-13 4-23" />
        <path d="M13 98c-6-5 2-7 4-10m128 15c-6-4-1-8 1-11" />
      </g>
    ) : id === "rain" || id === "understeer" ? (
      <path fill="currentColor" d="M24 51c6 14 7 19 3 21-6 4-11-4-9-9zm115 9c4 12 2 19-4 18-6-1-4-6 4-18zM18 97l-3 9-5-2zm127 0 4 13-6-1z" />
    ) : (
      <path fill="currentColor" d="m17 49 7 11-4 3-10-10zm-6 17 9 1-1 5-11-2zm131-15 7-6 3 5-8 6zm1 15 11-2 1 5-12 2zM21 109l3 5 6 2-6 2-3 6-2-6-6-2 6-3zm121 0 2 6 6 3-6 2-2 6-3-6-6-2 6-3z" />
    )}
  </svg>;
}
