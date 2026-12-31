import { BADGE_ART } from "./badgeArt";
import styles from "./Logo.module.css";

/** The length is fixed, so a slow font does not change the size of the logo. */
function Word({ word, x, y, size, length, plain = false }: { word: string; x: number; y: number; size: number; length: number; plain?: boolean }) {
  const shared = { fontSize: size, textLength: length, lengthAdjust: "spacingAndGlyphs" as const }, drop = size * .055;
  return plain ? <text {...shared} x={x} y={y} className={styles.dark}>{word}</text> : <g strokeWidth={size * .15}>
    <text {...shared} x={x + drop} y={y + drop} className={`${styles.outlined} ${styles.dark}`}>{word}</text>
    <text {...shared} x={x} y={y} className={styles.outlined}>{word}</text>
  </g>;
}

function Plate({ d }: { d: string }) {
  return <><path d={d} transform="translate(5 5)" className={styles.dark} /><path d={d} className={styles.plate} /></>;
}

const Badge = () => BADGE_ART.map(({ d, fill, stroke, width }, i) => <path key={i} d={d} fill={fill} stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />);

/** The club badge with the name across it. A low screen has no room for it and gets the same parts side by side. */
export function Logo({ className = "", decorative = false }: { className?: string; decorative?: boolean }) {
  const Tag = decorative ? "span" : "h1";
  return <Tag className={`${styles.logo} ${className}`} aria-hidden={decorative || undefined}>
    {!decorative && <span className="sr-only">Puncak Racing</span>}
    <svg viewBox="34 -4 540 304" className={styles.round} aria-hidden="true">
      <Badge />
      <g transform="rotate(-5 300 190)">
        <Word word="PUNCAK" x={50} y={212} size={104} length={500} />
        <Plate d="M168 228H432L420 276H156Z" />
        <Word word="RACING" x={187} y={267} size={40} length={214} plain />
      </g>
    </svg>
    <svg viewBox="0 0 640 124" className={styles.wide} aria-hidden="true">
      <g transform="translate(-60 -3) scale(.42)"><Badge /></g>
      <g transform="rotate(-3 380 70)">
        <Word word="PUNCAK" x={102} y={88} size={68} length={318} />
        <Plate d="M446 40H626L615 88H435Z" />
        <Word word="RACING" x={457} y={77} size={35} length={150} plain />
      </g>
    </svg>
  </Tag>;
}
