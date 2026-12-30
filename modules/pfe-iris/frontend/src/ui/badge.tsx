import type { ReactNode } from 'react';
import styles from './ui.module.css';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const TONE_CLASS: Record<BadgeTone, string | undefined> = {
  neutral: styles['badgeNeutral'],
  info: styles['badgeInfo'],
  success: styles['badgeSuccess'],
  warning: styles['badgeWarning'],
  danger: styles['badgeDanger'],
};

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
}

export function Badge({ tone = 'neutral', children }: BadgeProps) {
  const toneClass = TONE_CLASS[tone] ?? '';
  return <span className={`${styles['badge'] ?? ''} ${toneClass}`}>{children}</span>;
}
