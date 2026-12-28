import type { ReactNode } from 'react';
import styles from './ui.module.css';

/** Liste vide : dire pourquoi et, s'il y a lieu, quoi faire. Un tableau a son `emptyMessage`. */
export function EmptyState({ children }: { children: ReactNode }) {
  return <p className={styles.muted}>{children}</p>;
}
