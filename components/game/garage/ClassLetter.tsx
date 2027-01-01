import type { CarClass } from "./carClass";
import styles from "./ClassLetter.module.css";

/** The class beside a driver or a car. Without one the place stays empty, so that the columns hold. */
export const ClassLetter = ({ cls }: { cls: CarClass | null }) => <span className={styles.letter}>{cls && <><span className="sr-only">class </span>{cls}</>}</span>;
