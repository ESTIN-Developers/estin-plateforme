import { ApiClientError } from './ui';

/**
 * Affichage des erreurs selon le design system : `VALIDATION_FAILED` sous les champs
 * (`detail.fields[].message`), toute autre erreur dans une `Alert` avec le `message` de l'API.
 */

export interface FieldError {
  path: string;
  rule?: string;
  message: string;
}

export const UNEXPECTED_ERROR = 'Une erreur inattendue est survenue. Réessayez.';

/** Message à afficher pour une erreur quelconque. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : UNEXPECTED_ERROR;
}

/** Champs en erreur d'une `VALIDATION_FAILED`, sinon liste vide. */
export function validationFields(error: unknown): FieldError[] {
  if (!(error instanceof ApiClientError) || error.code !== 'VALIDATION_FAILED') return [];
  const fields = (error.detail as { fields?: unknown } | null | undefined)?.fields;
  return Array.isArray(fields)
    ? fields.filter(
        (field): field is FieldError =>
          typeof field === 'object' &&
          field !== null &&
          typeof (field as FieldError).path === 'string' &&
          typeof (field as FieldError).message === 'string',
      )
    : [];
}

export interface FormErrors {
  /** Message de l'`Alert`, `null` si tout s'affiche sous les champs. */
  message: string | null;
  /** Messages des champs sans équivalent dans le formulaire, affichés dans l'`Alert`. */
  details: string[];
  /** Message à afficher sous chaque champ du formulaire, par nom de champ. */
  fields: Record<string, string>;
}

export const NO_FORM_ERRORS: FormErrors = { message: null, details: [], fields: {} };

/**
 * Champs d'un formulaire, pour placer les messages de `detail.fields` :
 * - liste de noms : un nom reçoit les erreurs de chemin `<nom>` (corps) ou `query.<nom>` (paramètre
 *   de requête, ex. un filtre envoyé à une liste) ;
 * - correspondance explicite chemin de l'API → nom du champ (`{ 'query.teacherId': 'supervisor' }`).
 */
export type FormFields = readonly string[] | Readonly<Record<string, string>>;

function fieldFor(path: string, formFields: FormFields): string | undefined {
  if (!Array.isArray(formFields)) return (formFields as Readonly<Record<string, string>>)[path];
  const name = path.startsWith('query.') ? path.slice('query.'.length) : path;
  return formFields.includes(name) ? name : undefined;
}

/**
 * Répartit une erreur entre les champs du formulaire et l'`Alert` : les champs connus reçoivent leur
 * message, les autres sont listés dans l'`Alert` avec le `message` de l'API ; toute autre erreur va
 * dans l'`Alert`.
 */
export function formErrors(error: unknown, formFields: FormFields = []): FormErrors {
  const invalid = validationFields(error);
  if (invalid.length === 0) {
    return { message: errorMessage(error), details: [], fields: {} };
  }
  const fields: Record<string, string> = {};
  const details: string[] = [];
  for (const field of invalid) {
    const name = fieldFor(field.path, formFields);
    if (name) fields[name] ??= field.message;
    else details.push(field.message);
  }
  return {
    message: details.length > 0 ? errorMessage(error) : null,
    details,
    fields,
  };
}

/** Message d'un enregistrement refusé parce que le référentiel (P2) ne répond pas (503). */
export const REFERENTIAL_UNAVAILABLE =
  "Le référentiel est injoignable\u00a0: rien n'est enregistré. Réessayez dans quelques minutes.";

/**
 * Comme `formErrors`, pour un enregistrement qui interroge le référentiel (salles, jurys) : un 503
 * donne un message lisible (« référentiel injoignable, réessayez ») au lieu du message technique.
 */
export function referentialFormErrors(error: unknown, formFields: FormFields = []): FormErrors {
  if (error instanceof ApiClientError && error.status === 503) {
    return { message: REFERENTIAL_UNAVAILABLE, details: [], fields: {} };
  }
  return formErrors(error, formFields);
}
