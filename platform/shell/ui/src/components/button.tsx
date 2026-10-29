import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../cx';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `primary` : action principale (une seule par écran). `danger` : action destructrice. */
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  /** Désactive le bouton et annonce « Chargement… » aux lecteurs d'écran. */
  loading?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  type = 'button',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'ds-button',
        `ds-button--${variant}`,
        size === 'sm' && 'ds-button--sm',
        className,
      )}
    >
      {loading ? 'Chargement…' : children}
    </button>
  );
}
