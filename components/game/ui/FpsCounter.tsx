"use client";

import { useEffect, useRef } from "react";
import { frameStats } from "../graphics/frameStats";
import styles from "./SimpleGameHUD.module.css";

export function FpsCounter() {
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let rendered = frameStats.rendered, at = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const fps = Math.round((frameStats.rendered - rendered) * 1000 / (now - at));
      rendered = frameStats.rendered;
      at = now;
      if (text.current) text.current.textContent = String(fps);
    }, 500);
    return () => clearInterval(timer);
  }, []);
  return <p className={styles.fps}><span ref={text}>--</span> FPS</p>;
}
