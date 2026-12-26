import { Poster } from "./Poster";
import styles from "./Notice.module.css";

/** `full` covers the empty screen of a first load. Otherwise a small note, as when the road ahead is late. */
export const LoadingSign = ({ children, full = true }: { children: React.ReactNode; full?: boolean }) => <div className={`${styles.loading} ${full ? styles.full : ""}`} data-cover={full || undefined}>
  {full && <Poster />}
  <p role="status" data-loading><span className={styles.dots} aria-hidden="true"><i /><i /><i /></span><span>{children}</span></p>
</div>;
