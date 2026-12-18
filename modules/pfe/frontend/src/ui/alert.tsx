import type { ReactNode, Ref } from 'react';
import { keepRefsIn } from './ref';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  /**
   * Message qui reçoit le focus après un envoi (erreur, confirmation) : avec une référence, il
   * devient focalisable par programme (`tabindex="-1"`), sans entrer dans l'ordre de tabulation.
   */
  ref?: Ref<HTMLDivElement>;
}

/** Classes « Sceau » de chaque ton : bandeau (encre, vert, ocre) ou erreur en ligne (rouge). */
const TONE_CLASS: Record<AlertTone, string> = {
  info: 'banner',
  success: 'banner ok',
  warning: 'banner warn',
  error: 'inline-error',
};

/**
 * Message contextuel. `error` et `warning` sont annoncés immédiatement aux lecteurs d'écran
 * (`role="alert"`), `info` et `success` poliment (`role="status"`). Le ton est aussi donné par
 * `data-tone`, sur lequel s'appuient les tests.
 *
 * Rendu de l'ancienne application : un bandeau (`banner`) dont l'en-tête coloré porte le titre, ou
 * une erreur en ligne (`inline-error`) au titre en gras. Une cote ou un identifiant du titre ou du
 * texte (« Vous êtes affecté au sujet PFE-2027-001 ») ne se coupe pas (`keepRefs`).
 */
export function Alert({ tone = 'info', title, children: content, ref }: AlertProps) {
  const heading = title && keepRefsIn(title);
  const children = keepRefsIn(content);
  const urgent = tone === 'error' || tone === 'warning';
  const role = urgent ? 'alert' : 'status';
  const focus = ref ? { ref, tabIndex: -1 } : {};
  if (tone === 'error') {
    return (
      <div className={TONE_CLASS.error} role={role} data-tone={tone} {...focus}>
        {heading && <b>{heading}</b>}
        <div>{children}</div>
      </div>
    );
  }
  return (
    <div className={TONE_CLASS[tone]} role={role} data-tone={tone} {...focus}>
      {heading && <p className="banner-h">{heading}</p>}
      <div className="banner-b">{children}</div>
    </div>
  );
}
