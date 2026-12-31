import { ArrowLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./menu.module.css";

export type Section = { id: string; label: string };
type Props = {
  title: string; titleId?: string; about?: ReactNode; context?: ReactNode;
  leave?: { label: string; run: () => void; back?: boolean; art?: ReactNode };
  sections?: { label: string; list: readonly Section[]; at: string; go: (id: string) => void };
  foot?: ReactNode; className?: string; children: ReactNode;
};

/** The sign that every menu is written on. */
export function Board({ title, titleId, about, context, leave, sections, foot, className = "", children }: Props) {
  const Leave = leave?.back ? ArrowLeft : X;
  const button = leave && <button type="button" data-item className={`${styles.button} ${styles.icon}`} onClick={leave.run} aria-label={leave.label} title={leave.label}>{leave.art ?? <Leave size={22} aria-hidden="true" />}</button>;
  return <div className={`${styles.board} ${sections ? styles.withRail : ""} ${className}`}>
    <header className={styles.head}>
      {leave?.back && button}
      <div>
        {context}
        <h1 id={titleId} className={styles.title}>{title}</h1>
        {about && <p className={styles.about}>{about}</p>}
      </div>
      {!leave?.back && button}
    </header>
    {sections && <nav className={`${styles.rail} ${styles.scroll}`} aria-label={sections.label}>
      {sections.list.map(({ id, label }) => <button key={id} type="button" data-item className={styles.section} aria-pressed={id === sections.at} onClick={() => sections.go(id)}>{label}</button>)}
    </nav>}
    <div className={styles.main}>{children}</div>
    {foot && <footer className={styles.foot}>{foot}</footer>}
  </div>;
}
