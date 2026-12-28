"use client";

import { useEffect, useState } from "react";
import { getActiveGamepad } from "../physics/useGamepad";
import { useGameStore } from "../stores/useGameStore";
import { useStage } from "./stage";

const LOOK_EVERY_MS = 300;

/** The controller. On the road the driving code watches for one, on Home nothing else does. */
export function usePad(): { connected: boolean; name: string } {
  const road = useStage(state => state.stage === "drive"), connected = useGameStore(state => state.controllerConnected), driving = useGameStore(state => state.controllerName);
  const [name, setName] = useState("");
  useEffect(() => {
    if (road) return;
    const look = () => {
      const pad = getActiveGamepad();
      setName(pad ? pad.id.replace(/\s*\(.*?\)/g, "").trim() || "Controller" : "");
    };
    const timer = setInterval(look, LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, [road]);
  return road ? { connected, name: driving } : { connected: !!name, name };
}
