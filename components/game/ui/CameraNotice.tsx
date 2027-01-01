"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { cameraOf } from "../camera/cameraModes";
import { useCameraStore } from "../camera/useCameraStore";
import { COCKPITS } from "../cockpit/cockpits";
import { useCockpitFiles } from "../cockpit/useCockpitFiles";
import { useCockpitStore } from "../cockpit/useCockpitStore";
import { useGarageStore } from "../garage/useGarageStore";
import styles from "./SimpleGameHUD.module.css";

const SHOWN_MS = 1500, FAILED_MS = 4000;

/** Names the camera for a moment after a change, offers the cockpit for download, and tells how that goes. */
export function CameraNotice() {
  const [name, setName] = useState<string | null>(null);
  const cockpit = useCockpitStore(({ state }) => state), chosen = useCameraStore(({ mode }) => mode === "cockpit");
  const car = useGarageStore(({ build }) => build.car), { wanted, download } = useCockpitFiles(), offer = chosen && !wanted.includes(car) ? COCKPITS[car] : undefined;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (text: string, ms: number) => {
      clearTimeout(timer);
      setName(text);
      timer = setTimeout(() => setName(null), ms);
    };
    const camera = useCameraStore.subscribe(({ mode }, before) => {
      if (mode !== before.mode) show(cameraOf(mode, useGarageStore.getState().build.car).name, SHOWN_MS);
    });
    const loaded = useCockpitStore.subscribe(({ state }, before) => {
      if (state === before.state || useCameraStore.getState().mode !== "cockpit") return;
      if (state === "ready") show("Cockpit", SHOWN_MS);
      else if (state === "failed") show("Bonnet. The cockpit could not be downloaded.", FAILED_MS);
    });
    return () => {
      camera();
      loaded();
      clearTimeout(timer);
    };
  }, []);
  const text = chosen && cockpit === "loading" ? "Loading cockpit" : name;
  return <div className={`${styles.toll} ${styles.cameraName}`}>
    <div role="status">{offer ? <p><b>Cockpit</b>Not downloaded yet</p> : text && <p><b>Camera</b>{text}</p>}</div>
    {offer && <button type="button" className={styles.download} onClick={() => download(car)}><Download size={16} aria-hidden="true" /> Download cockpit, {offer.megabytes} MB</button>}
  </div>;
}
