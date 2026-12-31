import { ChevronLeft } from "lucide-react";
import type { ComponentProps } from "react";
import { Board } from "./Board";
import { Logo } from "./Logo";
import styles from "./MenuLayout.module.css";

type Props = Omit<ComponentProps<typeof Board>, "context" | "leave"> & {
  context?: string;
  onBack: () => void;
  back?: string;
};

/** Shared header and content area for the menus over the road scene. */
export function MenuBoard({ context, onBack, back = "Back", className = "", ...props }: Props) {
  return <Board {...props} className={`${styles.board} ${className}`}
    context={<p className={styles.context}>{context && <>{context} <span>/</span> </>}Genting Highlands</p>}
    leave={{
      label: back,
      run: onBack,
      back: true,
      art: <span className={styles.backBadge}>
        <span className={styles.backIcon} aria-hidden="true"><ChevronLeft size={36} strokeWidth={3} /></span>
        <Logo className={styles.badge} decorative />
      </span>,
    }}
  />;
}
