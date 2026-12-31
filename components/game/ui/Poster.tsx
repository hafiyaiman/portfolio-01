import styles from "./Poster.module.css";

/** Shared backdrop for full-screen loading and notices. */
export function Poster() {
  return <div className={styles.poster} aria-hidden="true" />;
}
