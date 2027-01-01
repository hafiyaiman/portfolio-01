"use client";

import { useEffect, useState } from "react";
import { MapPin, UserRound } from "lucide-react";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import type { Road } from "../multiplayer/raceMessages";
import { instantOf, type TimeChoice } from "../weather/times";
import { roadNow, useWeatherStore } from "../weather/useWeatherStore";
import styles from "./MenuStatus.module.css";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });

export function MenuStatus({ raceRoad, compact = false, timeOverride }: { raceRoad?: Road; compact?: boolean; timeOverride?: TimeChoice }) {
  const [now, setNow] = useState(Date.now);
  const { behind, time, forced, pretend } = useWeatherStore();
  const { name, status, players } = useRoomStore();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  return <div className={`${styles.bar} ${compact ? styles.compact : ""}`}>
    {!compact && <p className={styles.strip}><MapPin size={13} aria-hidden="true" /><strong>Genting Highlands</strong></p>}
    <div className={styles.conditions}>
      <p className={styles.strip}>
        <span>Time <strong>{clock.format(instantOf(timeOverride ?? forced?.time ?? time, pretend?.now ?? now + behind))}</strong></span>
        <span>Road <strong>{raceRoad ?? roadNow()}</strong></span>
        {inRoom(status) && <span>Room <strong>{players.length + 1} drivers</strong></span>}
      </p>
      {name && <p className={styles.strip}><UserRound size={13} aria-hidden="true" /><strong>{name}</strong></p>}
    </div>
  </div>;
}
