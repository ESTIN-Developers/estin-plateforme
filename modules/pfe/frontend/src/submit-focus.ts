import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { FormErrors } from './errors';

/**
 * Focus après un envoi (N-2). Le bouton d'envoi, désactivé pendant l'envoi, perd le focus : sans
 * ces règles, il reste sur la page (`body`) et le lecteur d'écran n'est pas amené au résultat.
 * - refus : premier champ invalide (erreur sous le champ), sinon le message d'erreur ;
 * - réussite : la confirmation.
 * Les messages ciblés sont des `Alert` (ou `FormErrorAlert`) à qui l'on passe une référence.
 */

type Target = RefObject<HTMLElement | null>;

/** Premier champ invalide (`aria-invalid="true"`) dans `root`, ou `null`. */
export function firstInvalid(root: HTMLElement | null | undefined): HTMLElement | null {
  return root?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null;
}

const hasErrors = (errors: FormErrors) =>
  errors.message !== null || errors.details.length > 0 || Object.keys(errors.fields).length > 0;

/**
 * À chaque envoi refusé (nouvel objet `errors`, non vide) : focus sur le premier champ invalide de
 * `form`, sinon sur `message`.
 */
export function useErrorFocus(
  errors: FormErrors | null,
  form: Target | null,
  message: Target,
): void {
  useEffect(() => {
    if (!errors || !hasErrors(errors)) return;
    (firstInvalid(form?.current) ?? message.current)?.focus();
  }, [errors, form, message]);
}

/** Dès que `shown` est vrai (ou change), focus sur `target` : la confirmation d'un envoi réussi. */
export function useFocusWhen(shown: unknown, target: Target): void {
  useEffect(() => {
    if (shown) target.current?.focus();
  }, [shown, target]);
}

/**
 * Panneau ou formulaire ouvert à la demande : à l'ouverture (montage), le focus va à sa cible
 * (`target`, son titre focalisable par programme), qui vient à l'écran.
 */
export function useFocusOnOpen(target: Target): void {
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView?.({ block: 'nearest' });
  }, [target]);
}

/**
 * Panneau qui remplace le bouton qui l'ouvre (N3-2) : à sa fermeture (« Annuler », « Fermer »), le
 * bouton revient et reprend le focus. `shown` : le bouton est affiché ; la fonction rendue est à
 * appeler par la fermeture, avant de refermer le panneau. Une fermeture après un envoi réussi ne
 * l'appelle pas : le focus va alors à la confirmation.
 */
export function useReturnFocus(shown: boolean, target: Target): () => void {
  const returning = useRef(false);
  useEffect(() => {
    if (!shown || !returning.current) return;
    returning.current = false;
    target.current?.focus();
  }, [shown, target]);
  return useCallback(() => {
    returning.current = true;
  }, []);
}
