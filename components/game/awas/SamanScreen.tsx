"use client";

import { useState } from "react";
import { Download, Share2, Trophy } from "lucide-react";
import { MenuScreen, resume } from "../ui/MenuScreen";
import { openScreen } from "../ui/menuStore";
import layout from "../ui/MenuLayout.module.css";
import menu from "../ui/menu.module.css";
import { useAwasStore } from "./awasControl";
import { SPEED_LIMIT } from "./awasRule";
import { speedLine, useAwasBoard } from "./awasScores";
import { fileName, samanLines, shareText } from "./samanText";
import styles from "./Saman.module.css";

const fileOf = (blob: Blob, name: string) => new File([blob], name, { type: blob.type });
const canShare = (file: File) => typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });

/** The last summons, to look at, share and keep. */
export function SamanScreen({ onBack }: { onBack: () => void }) {
  const { saman, picture } = useAwasStore(), line = speedLine(useAwasBoard(({ news }) => news)), [notice, setNotice] = useState("");
  if (!saman) return <MenuScreen title="AWAS summons" onBack={onBack}><p className={menu.note}>You have no summons. Drive faster than {SPEED_LIMIT} km/h past the AWAS camera at Gohtong Jaya to get one.</p></MenuScreen>;
  const ready = picture && picture !== "failed" ? picture : null, name = fileName(saman), file = ready && fileOf(ready.blob, name), shares = !!file && canShare(file);
  const share = async () => {
    try { await navigator.share({ files: [file!], text: shareText(saman) }); setNotice(""); }
    // Closing the list of apps is no failure.
    catch (error) { if ((error as Error).name !== "AbortError") setNotice("The picture could not be shared. Save it and send it yourself."); }
  };
  const save = ready && <a data-item data-first={!shares || undefined} className={`${menu.button} ${shares ? "" : menu.primary}`} href={ready.url} download={name} onClick={() => setNotice("Saved to your downloads.")}><Download size={18} aria-hidden="true" /> Save picture</a>;
  return <MenuScreen split title="AWAS summons" onBack={onBack} about={<>{saman.car}{saman.plate && `, ${saman.plate}`}</>}>
    <div className={styles.screen}>
      <div className={styles.frame}>
        {/* eslint-disable-next-line @next/next/no-img-element -- made on this device a moment ago */}
        {ready ? <img src={ready.url} alt={`Camera picture of your car. ${samanLines(saman).join(". ")}`} width={1080} height={1120} />
          : <p role="status">{picture === "failed" ? "The camera picture could not be made on this device. Your speed still counts." : "Developing the picture."}</p>}
      </div>
      <div className={`${layout.panel} ${styles.side}`}>
        <h2>Top speed</h2>
        <p className={styles.speed}>{Math.floor(saman.kmh)} <small>km/h</small></p>
        <p className={menu.note}>{Math.floor(saman.kmh) - SPEED_LIMIT} km/h over the limit. {line}</p>
        <div className={styles.actions}>
          {shares && <button type="button" data-item data-first className={`${menu.button} ${menu.primary}`} onClick={share}><Share2 size={18} aria-hidden="true" /> Share</button>}
          {save}
          <button type="button" data-item className={menu.button} onClick={() => { useAwasBoard.setState({ wanted: true }); openScreen("leaderboard"); }}><Trophy size={18} aria-hidden="true" /> AWAS leaderboard</button>
          <button type="button" data-item data-first={!ready || undefined} className={menu.button} onClick={resume}>Drive on</button>
        </div>
        <p className={menu.note} role="status">{notice}</p>
      </div>
    </div>
  </MenuScreen>;
}
