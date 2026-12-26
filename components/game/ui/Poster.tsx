import { FAR, MIDDLE, MOUNTAIN, NEAR, ROAD, SUMMIT, WHOLE_ROAD } from "./posterArt";
import styles from "./Poster.module.css";

const VIEW = { viewBox: "0 0 1600 900", preserveAspectRatio: "xMaxYMax slice" };
const [X, Y] = SUMMIT;
/** The hotels on the summit: x from the middle, width, height, colour. */
const TOWERS: [number, number, number, string][] = [[-66, 26, 30, "#0b2530"], [-38, 20, 52, "#0b2530"], [-16, 34, 40, "#0b2530"], [20, 18, 62, "#0b2530"], [40, 30, 34, "#0b2530"]];
const STRIPES = ["#ffcf33", "#ff8f9c", "#fff1dc", "#5fd0c5"];

/** The mountain of every menu, with the real road up to the resort. */
export function Poster({ children }: { children?: React.ReactNode }) {
  return <div className={styles.poster} aria-hidden="true">
    <svg {...VIEW} className={styles.layer}>
      <defs>
        <linearGradient id="poster-sky" x2="0" y2="1"><stop stopColor="#f2331b" /><stop offset=".45" stopColor="#ff5a36" /><stop offset=".72" stopColor="#ffa07a" /></linearGradient>
        <linearGradient id="poster-mountain" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="200" y2="760"><stop stopColor="#0f4550" /><stop offset="1" stopColor="#1c7a7c" /></linearGradient>
        <linearGradient id="poster-middle" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="380" y2="760"><stop stopColor="#a52c38" /><stop offset="1" stopColor="#e8674f" /></linearGradient>
        <pattern id="poster-dots" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="7" cy="7" r="4.4" fill="#f2331b" /></pattern>
        <linearGradient id="poster-fade" x2="0" y2="1"><stop offset=".45" stopColor="#000" /><stop offset="1" stopColor="#fff" /></linearGradient>
        <mask id="poster-low"><circle cx={X - 40} cy="300" r="262" fill="url(#poster-fade)" /></mask>
      </defs>
      <rect width="1600" height="900" fill="url(#poster-sky)" />
      {/* Rays from the sun, like the lines of a racing comic. */}
      <g fill="#ff7a4d" opacity=".5">{Array.from({ length: 18 }, (_, i) => <path key={i} d={`M${X - 40} 300L1400 -900L1520 -900Z`} transform={`rotate(${i * 20} ${X - 40} 300)`} />)}</g>
      <circle cx={X - 40} cy="300" r="262" fill="#fff1dc" />
      <rect x={X - 320} y="20" width="560" height="560" fill="url(#poster-dots)" mask="url(#poster-low)" />
      <path d={FAR} fill="#ee5a43" />
      <path d={MIDDLE} fill="url(#poster-middle)" />
    </svg>
    <div className={`${styles.mist} ${styles.back}`} />
    <svg {...VIEW} className={styles.layer}>
      <g transform={`translate(${X} ${Y + 6})`}>
        {TOWERS.map(([x, width, height, color]) => <g key={x}>
          <rect x={x} y={-height} width={width} height={height + 24} fill={color} />
          {Array.from({ length: Math.floor(height / 8) }, (_, row) => <rect key={row} x={x + 3} y={5 - height + row * 8} width={width - 6} height="3" fill={STRIPES[(row + Math.abs(x)) % 4]} />)}
        </g>)}
      </g>
      <path d={MOUNTAIN} fill="url(#poster-mountain)" />
      {ROAD.map((piece, i) => <path key={i} d={piece} fill="none" stroke="#0b2530" strokeWidth={17 - i * 2.6} strokeLinejoin="round" strokeLinecap="round" />)}
      {ROAD.map((piece, i) => <path key={i} d={piece} fill="none" stroke="#ffcf33" strokeWidth={7 - i * 1.1} strokeLinejoin="round" strokeLinecap="round" />)}
    </svg>
    {/* Headlights on their way up. */}
    <svg {...VIEW} className={`${styles.layer} ${styles.lights}`}>
      <path d={WHOLE_ROAD} pathLength="1000" /><path d={WHOLE_ROAD} pathLength="1000" />
    </svg>
    <div className={`${styles.mist} ${styles.front}`} />
    <svg {...VIEW} className={styles.layer}><path d={NEAR} fill="#0b2530" /></svg>
    {children}
  </div>;
}
