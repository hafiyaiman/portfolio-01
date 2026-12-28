import type { ReactNode } from "react";
import type { PackId } from "./packMessages";

const INK = "#0b2530", PAPER = "#fff1dc", PICK = "#ffcf33", SUN = "#ff4b2b", STEEL = "#b9c4c6";

/** The housing of a turbo with its wheel. */
const TURBO = <>
  <path d="M34 12H54V27C60 32 62 39 60 46 57 57 47 61 36 60 21 59 10 48 10 34 10 20 21 12 34 12Z" fill={STEEL} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <path d="M49 12H59V27H49Z" fill={SUN} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <circle cx="35" cy="36" r="15" fill={INK} />
  {Array.from({ length: 7 }, (_, i) => <path key={i} d="M35 34C31 30 31 25 35 22 39 25 40 30 35 34Z" fill={PICK} transform={`rotate(${i * 360 / 7} 35 36)`} />)}
  <circle cx="35" cy="36" r="3.6" fill={PAPER} stroke={INK} strokeWidth="1.5" />
</>;
/** The batik umbrella. */
const PAYUNG = <>
  <path d="M35 34V56C35 62 26 62 26 56" fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />
  <path d="M35 34V56C35 62 26 62 26 56" fill="none" stroke={PICK} strokeWidth="3" strokeLinecap="round" />
  <path d="M6 37C8 19 20 10 35 10S62 19 64 37C60 32 54 32 50 37 46 32 40 32 35 37 30 32 24 32 20 37 16 32 10 32 6 37Z" fill="#a52438" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <path d="M35 10C26 16 21 26 20 36M35 10C44 16 49 26 50 36M35 10V35" fill="none" stroke={INK} strokeWidth="1.8" />
  <path d="M9 30 13 23 17 30ZM23 30 27 22 32 30ZM38 30 43 22 47 30ZM53 30 57 23 61 30Z" fill={PICK} />
  <path d="M35 5V11" stroke={INK} strokeWidth="4" strokeLinecap="round" />
</>;
/** Tea with milk, pulled from a steel cup into a glass. */
const TEH = <>
  <path d="M42 15C33 17 28 24 28 46" fill="none" stroke={INK} strokeWidth="10" strokeLinecap="round" />
  <path d="M10 34H47L42 65H15Z" fill="#dfeaea" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <path d="M13.6 43H43.4L40.4 62H16.6Z" fill="#c98552" />
  <path d="M13 40C17 37 21 40 25 38 30 36 35 40 44 38L43 46C37 48 33 45 28 47 23 49 19 45 14 47Z" fill="#f0d3ad" />
  <path d="M42 15C33 17 28 24 28 43" fill="none" stroke="#c98552" strokeWidth="5" strokeLinecap="round" />
  <path d="M38 14 53 3 66 21 50 32Z" fill={STEEL} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <path d="M49 13 57 24" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
  <path d="M60 12C70 8 72 22 63 25" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
  <path d="M19 50 20.5 58" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".6" />
</>;
/** The mist of the hills, with the road going into it. */
const KABUS = <>
  <path d="M4 44 21 17 32 31 43 12 66 44Z" fill="#3f7257" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <path d="M29 40H41L51 65H19Z" fill="#46545a" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <path d="M35 44V49M35 54V61" stroke={PICK} strokeWidth="3" strokeLinecap="round" />
  {[["M9 32H47", "#e3edee"], ["M20 43H62", "#fff"], ["M7 54H40", "#e3edee"]].map(([line, colour]) => <g key={line} fill="none" strokeLinecap="round"><path d={line} stroke={INK} strokeWidth="11.5" /><path d={line} stroke={colour} strokeWidth="7" /></g>)}
</>;
/** The face of a long-tailed macaque. */
const MONYET = <>
  <circle cx="10" cy="35" r="7.5" fill="#d79a78" stroke={INK} strokeWidth="3" /><circle cx="60" cy="35" r="7.5" fill="#d79a78" stroke={INK} strokeWidth="3" />
  <path d="M35 4 40 11C54 12 60 23 58 37 57 53 47 64 35 64S13 53 12 37C10 23 16 12 30 11Z" fill="#8a7458" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  <path d="M35 27C28 18 17 23 19 34 20 39 22 41 22 46 22 54 28 59 35 59S48 54 48 46C48 41 50 39 51 34 53 23 42 18 35 27Z" fill="#e3b08e" />
  <circle cx="27.5" cy="33" r="4.2" fill={INK} /><circle cx="42.5" cy="33" r="4.2" fill={INK} /><circle cx="29" cy="31.6" r="1.4" fill="#fff" /><circle cx="44" cy="31.6" r="1.4" fill="#fff" />
  <path d="M32 43 33.5 45M38 43 36.5 45M27 50C31 54 39 54 43 50" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
</>;
/** The fruit with its spikes and stem. */
const DURIAN = <>
  <path d="M35 15C34 9 37 6 42 4" fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" /><path d="M35 15C34 9 37 6 42 4" fill="none" stroke="#8b6a3a" strokeWidth="4" strokeLinecap="round" />
  <path d={Array.from({ length: 36 }, (_, i) => { const turn = i * Math.PI / 18, far = i % 2 ? 1 : 0.83; return `${i ? "L" : "M"}${(35 + 29 * far * Math.sin(turn)).toFixed(1)} ${(39 - 27 * far * Math.cos(turn)).toFixed(1)}`; }).join("") + "Z"} fill="#93a03c" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
  {[[35, 21], [24, 28], [46, 28], [17, 38], [35, 34], [53, 38], [26, 42], [44, 42], [20, 51], [35, 50], [50, 51], [35, 60]].map(([x, y]) => <path key={`${x} ${y}`} d={`M${x - 5} ${y + 4}L${x} ${y - 5}L${x + 5} ${y + 4}Z`} fill="#c9c65a" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />)}
</>;
const PICTURES: Record<PackId, ReactNode> = { turbo: TURBO, payung: PAYUNG, teh: TEH, kabus: KABUS, monyet: MONYET, durian: DURIAN };

export const PackPicture = ({ pack }: { pack: PackId }) => <svg viewBox="0 0 70 70" aria-hidden="true"><circle cx="35" cy="35" r="33.5" fill={PAPER} stroke={INK} strokeWidth="2" />
  <g transform="translate(6.3 6.3) scale(.82)">{PICTURES[pack]}</g></svg>;
