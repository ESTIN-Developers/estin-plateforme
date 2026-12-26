import type { Ref } from 'react';
import { Alert, keepRefs } from '../ui';
import { formErrors, type FormErrors } from '../errors';

/**
 * `Alert` d'erreur d'un formulaire : message de l'API et champs sans équivalent dans le formulaire.
 * Avec `fieldLabels` (libellé de chaque champ, dans l'ordre du formulaire), c'est aussi le
 * récapitulatif des champs en erreur, affiché en tête du formulaire même quand chaque message est
 * déjà sous son champ : sur un long formulaire, le premier champ signalé peut être loin. Une cote
 * ou un identifiant d'un message de l'API (« … soutenance programmée (S-0001). ») ne se coupe pas.
 */
export function FormErrorAlert({
  errors,
  title,
  fieldLabels,
  ref,
}: {
  errors: FormErrors;
  title?: string;
  fieldLabels?: Readonly<Record<string, string>>;
  /** Message qui reçoit le focus après un envoi refusé (`useErrorFocus`). */
  ref?: Ref<HTMLDivElement>;
}) {
  const fields = fieldLabels
    ? Object.entries(fieldLabels).filter(([name]) => errors.fields[name] !== undefined)
    : [];
  if (!errors.message && fields.length === 0) return null;
  return (
    <Alert tone="error" title={title} ref={ref}>
      {errors.message && <p>{keepRefs(errors.message)}</p>}
      {errors.details.length > 0 && (
        <ul>
          {errors.details.map((detail) => (
            <li key={detail}>{keepRefs(detail)}</li>
          ))}
        </ul>
      )}
      {fields.length > 0 && (
        <>
          <p>Corrigez les champs signalés&nbsp;:</p>
          <ul>
            {fields.map(([name, label]) => (
              <li key={name}>
                {label}&nbsp;: {keepRefs(errors.fields[name] ?? '')}
              </li>
            ))}
          </ul>
        </>
      )}
    </Alert>
  );
}

/**
 * Erreur de chargement d'une page (`state.error` de `useApiData`) : message de l'API, et tous les
 * messages de `detail.fields` d'une `VALIDATION_FAILED`. Une page dont les champs (filtres d'une
 * liste) affichent eux-mêmes leur erreur calcule une fois `formErrors(state.error, CHAMPS)`, passe
 * `.fields.<nom>` sous chaque champ et le résultat à `FormErrorAlert` (R42) : rien n'est perdu.
 */
export function LoadErrorAlert({ error, title }: { error: unknown; title: string }) {
  return <FormErrorAlert errors={formErrors(error)} title={title} />;
}
