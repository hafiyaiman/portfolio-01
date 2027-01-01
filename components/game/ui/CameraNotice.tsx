"use client";

import { useEffect, useState } from "react";
import { cameraOf } from "../camera/cameraModes";
import { useCameraStore } from "../camera/useCameraStore";
import { useCockpitStore } from "../cockpit/useCockpitStore";
import { useGarageStore } from "../garage/useGarageStore";
import styles from "./SimpleGameHUD.module.css";

const SHOWN_MS = 1500, FAILED_MS = 4000;

/** Names the camera for a moment after a change, and tells how the download of a cockpit goes. */
export function CameraNotice() {
  const [name, setName] = useState<string | null>(null);
  const cockpit = useCockpitStore(({ state }) => state), chosen = useCameraStore(({ mode }) => mode === "cockpit");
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
  return <div className={`${styles.toll} ${styles.cameraName}`} role="status">{text && <p><b>Camera</b>{text}</p>}</div>;
}
