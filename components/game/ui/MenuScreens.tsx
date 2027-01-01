"use client";

import type { ReactNode } from "react";
import { ChaseScreen } from "../chase/ChaseScreen";
import { SamanScreen } from "../awas/SamanScreen";
import { CarScreen } from "../garage/CarScreen";
import { HuntScreen } from "../hunt/HuntScreen";
import { PackScreen } from "../packs/PackScreen";
import { RaceScreen } from "../race/RaceScreen";
import { LeaderboardScreen } from "../scores/LeaderboardScreen";
import { TandemScreen } from "../tandem/TandemScreen";
import { FriendsScreen } from "./FriendsScreen";
import { FunPlayScreen } from "./FunPlayScreen";
import { LeaveSign } from "./LeaveSign";
import { backScreen, useMenu } from "./menuStore";
import { RestartSign } from "./RestartSign";
import { SettingsScreen } from "./SettingsScreen";


/** The open screen, or else `root`, which is Home or pause. */
export function MenuScreens({ root }: { root: ReactNode }) {
  switch (useMenu(({ stack }) => stack.at(-1))) {
    case "chase": return <ChaseScreen onBack={backScreen} />;
    case "race": return <RaceScreen onBack={backScreen} />;
    case "fun": return <FunPlayScreen onBack={backScreen} />;
    case "pack": return <PackScreen onBack={backScreen} />;
    case "hunt": return <HuntScreen onBack={backScreen} />;
    case "tandem": return <TandemScreen onBack={backScreen} />;
    case "car": return <CarScreen onBack={backScreen} />;
    case "friends": return <FriendsScreen onBack={backScreen} />;
    case "settings": return <SettingsScreen onBack={backScreen} />;
    case "leaderboard": return <LeaderboardScreen onBack={backScreen} />;
    case "saman": return <SamanScreen onBack={backScreen} />;
    case "restart": return <RestartSign onBack={backScreen} />;
    case "leave": return <LeaveSign onBack={backScreen} />;
    default: return root;
  }
}
