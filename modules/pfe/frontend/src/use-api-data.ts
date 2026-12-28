import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from './errors';

/**
 * État d'un chargement. En erreur, `error` garde l'erreur d'origine (souvent une `ApiClientError`) :
 * la page en tire les messages de champs d'une `VALIDATION_FAILED` (`formErrors(state.error, …)`).
 */
export type ApiData<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: unknown; message: string };

/**
 * Charge les données d'une page et les recharge à la demande (`reload`, après une action).
 * `load` doit être stable (`useCallback`) : un nouveau `load` (filtres, page) relance le chargement,
 * en gardant les données précédentes affichées jusqu'à la réponse. Les données facultatives d'une
 * page passent par `settle` ou `optional` (`./settle`) : leur échec ne masque pas le reste.
 */
export function useApiData<T>(load: () => Promise<T>): { state: ApiData<T>; reload: () => void } {
  const [state, setState] = useState<ApiData<T>>({ status: 'loading' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    // Une exception levée par `load` devient un état d'erreur, comme un refus de l'API.
    new Promise<T>((resolve) => resolve(load())).then(
      (data) => {
        if (active) setState({ status: 'ready', data });
      },
      (error: unknown) => {
        if (active) setState({ status: 'error', error, message: errorMessage(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [load, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  return { state, reload };
}
