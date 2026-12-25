'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, apiGet } from '@estin/shell-ui';

export const toApiError = (error: unknown) =>
  error instanceof ApiClientError
    ? error
    : new ApiClientError(0, {
        code: 'INTERNAL_ERROR',
        message: 'Une erreur inattendue est survenue. Rechargez la page.',
        detail: null,
      });

/** Réponse d’une route de liste. */
export interface List<T> {
  items: T[];
}

export interface Resource<T> {
  /** Dernière réponse pour ce chemin ; conservée pendant un rechargement. */
  data: T | undefined;
  error: ApiClientError | undefined;
  loading: boolean;
  reload: () => void;
}

interface Answer<T> {
  path: string;
  revision: number;
  data?: T | undefined;
  error?: ApiClientError;
}

/**
 * Lit `path` (GET) et le relit quand il change ou sur `reload`. La réponse à une demande dépassée
 * est ignorée. `null` : rien à lire pour l'instant. `read` : lecture autre qu'un seul GET, à
 * déclarer hors du composant pour rester la même d'un rendu à l'autre.
 */
export function useApi<T>(
  path: string | null,
  read: (path: string) => Promise<T> = apiGet<T>,
): Resource<T> {
  const [revision, setRevision] = useState(0);
  const [answer, setAnswer] = useState<Answer<T>>();

  useEffect(() => {
    if (path === null) return;
    let current = true;
    read(path).then(
      (data) => {
        if (current) setAnswer({ path, revision, data });
      },
      (error: unknown) => {
        if (!current) return;
        setAnswer((previous) => ({
          path,
          revision,
          data: previous?.path === path ? previous.data : undefined,
          error: toApiError(error),
        }));
      },
    );
    return () => {
      current = false;
    };
  }, [path, revision, read]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const known = answer?.path === path ? answer : undefined;
  const settled = known?.revision === revision;
  return {
    data: known?.data,
    error: settled ? known?.error : undefined,
    loading: path !== null && !settled,
    reload,
  };
}
