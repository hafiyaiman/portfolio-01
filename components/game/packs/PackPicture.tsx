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
/** Those that can be drawn from a pack so far. */
const PICTURES: Partial<Record<PackId, ReactNode>> = { turbo: TURBO, payung: PAYUNG };

export const PackPicture = ({ pack }: { pack: PackId }) => <svg viewBox="0 0 70 70" aria-hidden="true"><circle cx="35" cy="35" r="33.5" fill={PAPER} stroke={INK} strokeWidth="2" />
  <g transform="translate(6.3 6.3) scale(.82)">{PICTURES[pack]}</g></svg>;
