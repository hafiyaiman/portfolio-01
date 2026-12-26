"use client";

import { useEffect, useState } from "react";
import { TOLL } from "../environment/toll";
import { useTollPaid } from "../environment/tollPaid";
import styles from "./SimpleGameHUD.module.css";

const SHOWN_MS = 4000;

/** Names the fee for a moment after driving up through the toll. Nothing is really paid. */
export function TollNotice() {
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useTollPaid.subscribe(() => {
      clearTimeout(timer);
      setPaid(true);
      timer = setTimeout(() => setPaid(false), SHOWN_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);
  return <div className={styles.toll} role="status">
    {paid && <p><b>{TOLL.fee}</b> Genting Highlands Entry toll</p>}
  </div>;
}
