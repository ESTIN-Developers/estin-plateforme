'use client';

import { useEffect, useImperativeHandle, useRef, type ComponentType, type Ref } from 'react';
import { Button as ShellButton, type ButtonProps as ShellButtonProps } from '@estin/shell-ui';

export type { ButtonVariant } from '@estin/shell-ui';

export interface ButtonProps extends ShellButtonProps {
  /** Le bouton lui-même, par exemple pour lui rendre le focus à la fermeture de son panneau (N3-2). */
  ref?: Ref<HTMLButtonElement>;
}

/** `Button` de la coque transmet ses propriétés au `<button>`, `ref` compris, sans la déclarer. */
const RefButton = ShellButton as ComponentType<ButtonProps>;

/**
 * `Button` de la coque, qui reprend le focus à la fin d'un chargement : désactivé, il le perd (N-2) ;
 * la page peut ensuite le donner au résultat (erreur, confirmation).
 */
export function Button({ loading = false, ref, ...rest }: ButtonProps) {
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
  return <RefButton {...rest} ref={button} loading={loading} />;
}
