import type { PlatformRole } from '@estin/identity-core';
import { AccountsApiError, type AccountView } from './accounts-api';

/** État renvoyé par une action de formulaire d'administration des comptes. */
export interface AccountFormState {
  status: 'idle' | 'success' | 'error';
  /** Message général (succès ou erreur). */
  message?: string;
  /** Erreurs par champ (`email`, `personId`…). */
  fieldErrors?: Record<string, string>;
  /** Valeurs saisies, réaffichées après une erreur. */
  values?: Record<string, string>;
  account?: AccountView;
  /** Rôles effectifs après un remplacement réussi (A1-03). */
  roles?: PlatformRole[];
  /** Mot de passe provisoire : affiché une seule fois, jamais stocké ni mis dans l'adresse. */
  temporaryPassword?: string;
}

export const INITIAL_FORM_STATE: AccountFormState = { status: 'idle' };

/** Traduit une erreur d'API en état de formulaire affichable. */
export function errorState(error: unknown, values?: Record<string, string>): AccountFormState {
  if (error instanceof AccountsApiError) {
    const fieldErrors = error.fieldErrors;
    const message =
      error.status === 403
        ? error.code === 'AUTH_FORBIDDEN'
          ? "Vous n'avez pas les droits nécessaires pour gérer les comptes."
          : error.message
        : Object.keys(fieldErrors).length > 0
          ? 'Corrigez les champs signalés.'
          : error.message;
    return {
      status: 'error',
      message,
      ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
      ...(values ? { values } : {}),
    };
  }
  return {
    status: 'error',
    message: 'Une erreur inattendue est survenue. Réessayez.',
    ...(values ? { values } : {}),
  };
}

/** Champs texte d'un `FormData`, sans les champs internes de Next.js (`$ACTION_…`). */
export function formValues(form: FormData, fields: readonly string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of fields) {
    const value = form.get(field);
    if (typeof value === 'string') {
      values[field] = value;
    }
  }
  return values;
}
