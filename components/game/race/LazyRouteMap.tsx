"use client";

import dynamic from "next/dynamic";
import type { RaceRouteId } from "../multiplayer/raceRoutes";
import styles from "./RaceScreen.module.css";

const NoMap = () => <div className={styles.map} />;
/** The points of the road stay out of the first page load. A race can be chosen before they are there, and without them. */
export const LazyRouteMap = dynamic<{ route: RaceRouteId }>(() => import("./RouteMap").then(({ RouteMap }) => RouteMap, () => NoMap), { ssr: false, loading: NoMap });
