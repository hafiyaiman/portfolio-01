import type { LucideIcon } from "lucide-react";
import styles from "./Screens.module.css";
import menu from "./menu.module.css";

/** Choices side by side, of which one holds. */
export function Switch<T extends string>({ label, options, at, choose }: { label: string; options: readonly { id: T; label: string; icon?: LucideIcon }[]; at: T; choose: (id: T) => void }) {
  return <div role="group" aria-label={label} className={styles.switch} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map(({ id, label: name, icon: Icon }) => <button key={id} type="button" data-item aria-pressed={id === at} className={menu.section} onClick={() => choose(id)}>
      {Icon && <Icon size={17} aria-hidden="true" />} {name}
    </button>)}
  </div>;
}
