import type { Ref } from 'react';
import { Alert as ShellAlert, type AlertProps as ShellAlertProps } from '@estin/shell-ui';
import { keepRefsIn } from './ref';

export type AlertTone = NonNullable<ShellAlertProps['tone']>;

export interface AlertProps extends ShellAlertProps {
  /**
   * Message qui reçoit le focus après un envoi (erreur, confirmation) : avec une référence, il
   * devient focalisable par programme (`tabindex="-1"`), sans entrer dans l'ordre de tabulation.
   */
  ref?: Ref<HTMLDivElement>;
}

/**
 * `Alert` de la coque, dans un bloc qui porte le focus (elle n'accepte pas de `ref`) et le ton
 * (`data-tone`, repère des tests). Une cote du texte ne se coupe pas (`keepRefs`).
 */
export function Alert({ ref, tone = 'info', children, ...rest }: AlertProps) {
  return (
    <div data-tone={tone} {...(ref ? { ref, tabIndex: -1 } : {})}>
      <ShellAlert tone={tone} {...rest}>
        {keepRefsIn(children)}
      </ShellAlert>
    </div>
  );
}
