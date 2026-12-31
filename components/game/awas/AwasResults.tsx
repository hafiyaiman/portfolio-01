"use client";

import { useEffect, useState } from "react";
import { CARS } from "../garage/cars";
import { boardView } from "../scores/boardView";
import styles from "../scores/LeaderboardScreen.module.css";
import { showMe } from "../scores/scores";
import { aheadText, showName } from "../scores/scoreText";
import layout from "../ui/MenuLayout.module.css";
import menu from "../ui/menu.module.css";
import { SPEED_LIMIT } from "./awasRule";
import { kmhText, loadSpeeds, speedStanding, useAwasBoard } from "./awasScores";

/** What the list is of, in the place of the filters that it does not have. */
export const AwasAbout = () => <p className={menu.note}>Top speed on the Gohtong Jaya straight, caught by its two AWAS cameras. Go faster than {SPEED_LIMIT} km/h there in a free drive to get on the list.</p>;

/** The fastest at the AWAS cameras. */
export function AwasResults() {
  const { status, reply } = useAwasBoard(), [all, setAll] = useState(false), [notice, setNotice] = useState("");
  useEffect(() => { void loadSpeeds(); }, []);
  const trouble = status === "failed" || status === "daily", list = trouble ? null : reply?.speeds ?? null, rows = list ? boardView(list, all) : [], named = rows.filter(row => row !== "gap"), standing = list ? speedStanding(list) : "";
  const more = !!list && (list.of ?? list.rows.length) > boardView(list, false).filter(row => row !== "gap").length;
  const message = status === "failed" ? "The leaderboard could not be loaded. Check your connection and try again." : status === "daily" ? "The leaderboard has reached today's limit. It opens again at 8:00 am Malaysia time."
    : !list ? "Loading the leaderboard." : list.rows.length ? "" : "Nobody has been caught yet. Speed past an AWAS camera at Gohtong Jaya to be the first.";
  const show = async () => { const ok = await showMe(!reply?.shown); setNotice(ok ? "" : "Nothing has changed. Check your connection."); void loadSpeeds(); };
  return <section className={`${layout.panel} ${styles.results}`} aria-labelledby="board-results">
    <h2 id="board-results">Fastest at the camera</h2>
    <p className="sr-only" role="status">{message || standing}</p>
    {message && <p className={styles.message} aria-hidden="true">{message}</p>}
    {rows.length > 0 && <ol className={`${styles.list} ${styles.speeds}`} aria-label="Top speeds at the AWAS cameras" data-scroll={all || undefined} data-item={all || undefined} tabIndex={all ? 0 : undefined}>
      {rows.map((row, i) => { const above = rows[i - 1]; return row === "gap" ? <li key="gap" className={styles.gap} aria-hidden="true">...</li> : <li key={row.place} value={row.place} className={row.you ? styles.own : undefined} aria-current={row.you || undefined}>
        <span className={styles.place}>{row.place}</span>
        <span className={styles.driver}>{row.you ? "You" : showName(row, named)}</span>
        <span className={styles.car}>{CARS[row.car].short}</span>
        <span className={styles.result}>{kmhText(row.result)}</span>
        <span className={styles.behind}>{above && above !== "gap" ? `-${aheadText(above, row)}` : ""}</span>
      </li>; })}
    </ol>}
    <div className={styles.under}>
      {standing && <p>{standing}</p>}
      {more && <button type="button" data-item className={menu.link} onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all"}</button>}
      {trouble && <button type="button" data-item className={menu.button} onClick={() => void loadSpeeds()}>Try again</button>}
      {list && reply && <button type="button" data-item className={menu.link} aria-pressed={reply.shown} onClick={show}>Show my results: {reply.shown ? "On" : "Off"}</button>}
    </div>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
  </section>;
}
