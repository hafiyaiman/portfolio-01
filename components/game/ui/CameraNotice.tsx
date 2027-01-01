"use client";

import { useEffect, useState } from "react";
import { cameraOf } from "../camera/cameraModes";
import { useCameraStore } from "../camera/useCameraStore";
import styles from "./SimpleGameHUD.module.css";

const SHOWN_MS = 1500;

/** Names the camera for a moment after a change. */
export function CameraNotice() {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useCameraStore.subscribe(({ mode }, before) => {
      if (mode === before.mode) return;
      clearTimeout(timer);
      setName(cameraOf(mode).name);
      timer = setTimeout(() => setName(null), SHOWN_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);
  return <div className={`${styles.toll} ${styles.cameraName}`} role="status">{name && <p><b>Camera</b>{name}</p>}</div>;
}
