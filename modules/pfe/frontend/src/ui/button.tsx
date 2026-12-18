'use client';

import {
  useEffect,
  useImperativeHandle,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * `primary` : action principale (une seule par écran). `danger` : action destructrice.
   * `ghost` : action discrète, rendue comme un lien (`link-btn`).
   */
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  /**
   * Désactive le bouton et annonce « Chargement… » aux lecteurs d'écran. Désactivé, il perd le
   * focus : à la fin du chargement, il le reprend s'il est resté sur la page (N-2) ; la page peut
   * ensuite le donner au résultat (erreur, confirmation).
   */
  loading?: boolean;
  children: ReactNode;
  /**
   * Le bouton lui-même : par exemple pour lui rendre le focus à la fermeture du panneau qu'il a
   * ouvert (N3-2).
   */
  ref?: Ref<HTMLButtonElement>;
}

function variantClass(variant: ButtonVariant, small: boolean): string {
  if (variant === 'ghost') return cx('link-btn', small && 'sm');
  return cx('btn', `btn-${variant}`, small && 'btn-sm');
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  type = 'button',
  disabled,
  className,
  children,
  ref,
  ...rest
}: ButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => button.current as HTMLButtonElement, []);
  const wasLoading = useRef(loading);
  useEffect(() => {
    const finished = wasLoading.current && !loading;
    wasLoading.current = loading;
    if (finished && (document.activeElement === null || document.activeElement === document.body)) {
      button.current?.focus();
    }
  }, [loading]);
  return (
    <button
      {...rest}
      ref={button}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(variantClass(variant, size === 'sm'), className)}
    >
      {loading ? (
        <>
          {variant !== 'ghost' && <span className="spin" aria-hidden="true" />}
          Chargement…
        </>
      ) : (
        children
      )}
    </button>
  );
}
