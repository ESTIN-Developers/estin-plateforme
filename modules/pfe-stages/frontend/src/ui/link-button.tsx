import type { ReactNode } from 'react';
import type { ButtonVariant } from '@estin/shell-ui';
import { pagePath } from '../lib/paths';
import styles from './ui.module.css';

/** Lien vers une page du module, avec l'apparence d'un bouton. */
export function LinkButton({
  to,
  variant = 'primary',
  children,
}: {
  /** Chemin dans le module : `/sujets/nouveau`. */
  to: string;
  variant?: ButtonVariant;
  children: ReactNode;
}) {
  return (
    <a className={`ds-button ds-button--${variant} ${styles.linkButton}`} href={pagePath(to)}>
      {children}
    </a>
  );
}
