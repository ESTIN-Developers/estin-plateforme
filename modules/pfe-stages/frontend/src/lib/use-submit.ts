'use client';

import { useCallback, useRef, useState } from 'react';
import type { ApiClientError } from '@estin/shell-ui';
import { toApiError } from './use-api';

export interface Submission {
  pending: boolean;
  /** Dernier échec ; son `message` est à afficher près des boutons. */
  error: ApiClientError | undefined;
  /** Message de `VALIDATION_FAILED` pour le champ `name`. */
  fieldError: (name: string) => string | undefined;
  /** Lance l'action, sauf si la précédente est encore en cours. */
  run: <T>(action: () => Promise<T>, onSuccess?: (result: T) => void) => Promise<void>;
  reset: () => void;
}

interface FieldMessage {
  path: string;
  message: string;
}

function fieldsOf(error: ApiClientError | undefined): FieldMessage[] {
  if (error?.code !== 'VALIDATION_FAILED') return [];
  const detail = error.detail as { fields?: FieldMessage[] } | null | undefined;
  return detail?.fields ?? [];
}

/** Envoi d'un formulaire (voir `ui/form`) ou d'une action à l'API. */
export function useSubmit(): Submission {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiClientError>();

  const run = useCallback(async <T>(action: () => Promise<T>, onSuccess?: (result: T) => void) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(undefined);
    let outcome: { result: T } | undefined;
    try {
      outcome = { result: await action() };
    } catch (failure) {
      setError(toApiError(failure));
    }
    running.current = false;
    setPending(false);
    if (outcome) onSuccess?.(outcome.result);
  }, []);

  return {
    pending,
    error,
    fieldError: (name) => fieldsOf(error).find((field) => field.path === name)?.message,
    run,
    reset: useCallback(() => setError(undefined), []),
  };
}
