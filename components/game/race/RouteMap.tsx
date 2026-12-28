import { RACE_ROUTES, type RaceRouteId } from "../multiplayer/raceRoutes";
import { OVERVIEW, overviewAt, overviewPath, routePart } from "../ui/routeMap";
import styles from "./RaceScreen.module.css";

/** The whole road, with the chosen route on it. The text beside it says the same in words. */
export function RouteMap({ route }: { route: RaceRouteId }) {
  const { begin, end } = RACE_ROUTES[route];
  return <svg className={styles.map} viewBox={`-16 -2 ${OVERVIEW.width + 32} ${OVERVIEW.height + 4}`} aria-hidden="true">
    <path d={overviewPath} className={styles.road} />
    <path d={routePart(begin, end)} className={styles.part} />
    {(route === "loop" ? [["Start, finish", end] as const] : [["Start", begin], ["Finish", end]] as const).map(([name, metres]) => {
      const [x, y] = overviewAt(metres);
      return <g key={name} className={name !== "Finish" ? styles.start : styles.finish}>
        <circle cx={x} cy={y} r="2.8" />
        <text x={x + 5} y={y + 2}>{name}</text>
      </g>;
    })}
  </svg>;
}
