import { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from '@estin/shell-ui';
import { m } from './i18n';

export type Loaded<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string };

export const errorMessage = (error: unknown): string =>
  error instanceof ApiClientError ? error.message : m.common.unexpectedError;

/**
 * Charge des données et les recharge à la demande. `load` doit être stable (`useCallback`) : un
 * nouveau `load` (filtre, page) relance l'appel, et seule la dernière réponse compte.
 */
export function useLoaded<T>(load: () => Promise<T>): { state: Loaded<T>; reload: () => void } {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    load().then(
      (data) => active && setState({ status: 'ready', data }),
      (error: unknown) => active && setState({ status: 'error', message: errorMessage(error) }),
    );
    return () => {
      active = false;
    };
  }, [load, version]);
  const reload = useCallback(() => setVersion((current) => current + 1), []);
  return { state, reload };
}

export interface Submission {
  busy: boolean;
  /** Message général ; `null` si toutes les erreurs s'affichent sous les champs. */
  message: string | null;
  fields: Record<string, string>;
  /** Lance l'envoi ; renvoie `true` s'il a réussi. */
  run(action: () => Promise<unknown>, known?: readonly string[]): Promise<boolean>;
  fail(fields: Record<string, string>): void;
}

/**
 * Envoi d'un formulaire : bouton occupé, erreurs `VALIDATION_FAILED` sous leur champ, le reste en
 * message (affichage : `Form`).
 */
export function useSubmission(): Submission {
  const [state, setState] = useState<{
    busy: boolean;
    message: string | null;
    fields: Record<string, string>;
  }>({ busy: false, message: null, fields: {} });

  const run = useCallback(async (action: () => Promise<unknown>, known?: readonly string[]) => {
    setState({ busy: true, message: null, fields: {} });
    try {
      await action();
      setState({ busy: false, message: null, fields: {} });
      return true;
    } catch (error) {
      setState({ busy: false, ...splitError(error, known) });
      return false;
    }
  }, []);
  const fail = useCallback(
    (fields: Record<string, string>) => setState({ busy: false, message: null, fields }),
    [],
  );
  return { ...state, run, fail };
}

/** Répartit une erreur entre les champs connus du formulaire et le message général. */
export function splitError(
  error: unknown,
  known?: readonly string[],
): { message: string | null; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const others: string[] = [];
  const detail =
    error instanceof ApiClientError && error.code === 'VALIDATION_FAILED'
      ? (error.detail as { fields?: { path: string; message: string }[] } | null)
      : null;
  for (const { path, message } of detail?.fields ?? []) {
    const name = path.split('.').at(-1) ?? path;
    if (!known || known.includes(name)) fields[name] ??= message;
    else others.push(message);
  }
  if (Object.keys(fields).length === 0 && others.length === 0) {
    return { message: errorMessage(error), fields };
  }
  return { message: others.length > 0 ? others.join(' ') : null, fields };
}

/** Paramètre de l'adresse, lu après le montage (la page est d'abord rendue par le serveur). */
export function useSearchParam(name: string): string | null | undefined {
  const [value, setValue] = useState<string | null>();
  useEffect(() => {
    setValue(new URLSearchParams(window.location.search).get(name));
  }, [name]);
  return value;
}

/** Texte appliqué après une courte pause, pour ne pas appeler l'API à chaque frappe. */
export function useDebounced(value: string, delay = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
