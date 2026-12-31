import { RACE_ROUTES, type RaceRouteId } from "../multiplayer/raceRoutes";
import { OVERVIEW, overviewAt, overviewPath, routePart } from "../ui/routeMap";
import styles from "./RaceScreen.module.css";

/** The whole road, with the chosen route on it. The text beside it says the same in words. */
export function RouteMap({ route }: { route: RaceRouteId }) {
  const { begin, end } = RACE_ROUTES[route];
  return <svg className={styles.map} viewBox={`-12 -2 ${OVERVIEW.height + 24} ${OVERVIEW.width + 4}`} aria-hidden="true">
    <g transform={`translate(${OVERVIEW.height} 0) rotate(90)`}>
      <path d={overviewPath} className={styles.road} />
      <path d={routePart(begin, end)} className={styles.part} />
    </g>
    {(route === "loop" ? [["Start, finish", end] as const] : [["Start", begin], ["Finish", end]] as const).map(([name, metres]) => {
      const [y, fromRight] = overviewAt(metres);
      const x = OVERVIEW.height - fromRight;
      const right = x > OVERVIEW.height / 2;
      return <g key={name} className={name === "Finish" ? styles.finish : styles.start}>
        <circle cx={x} cy={y} r="2.8" />
        <text x={x + (right ? 5 : -5)} y={y - 5} textAnchor={right ? "end" : "start"}>{name}</text>
      </g>;
    })}
  </svg>;
}
