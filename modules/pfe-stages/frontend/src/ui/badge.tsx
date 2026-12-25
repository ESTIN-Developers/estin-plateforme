import type { ReactNode } from 'react';
import styles from './ui.module.css';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** Statut en toutes lettres ; la couleur ne porte jamais seule l'information. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`${styles.badge} ${styles[tone]}`}>{children}</span>;
}
