import { ApiClientError, apiGet, apiSend } from '@estin/shell-ui';

const BASE = '/api/v1/materiel';

/** Filtre vide ou absent : non envoyé. */
export type Query = Record<string, string | number | boolean | null | undefined>;

const withQuery = (path: string, query: Query = {}): string => {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '' && value !== false) {
      params.set(name, String(value));
    }
  }
  const text = params.toString();
  return `${BASE}${path}${text ? `?${text}` : ''}`;
};

/** Session finie en cours de route : la connexion de la plateforme ramènera à la page courante. */
async function guarded<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      const { pathname, search } = window.location;
      window.location.assign(`/connexion?${new URLSearchParams({ retour: pathname + search })}`);
    }
    throw error;
  }
}

export const get = <T>(path: string, query?: Query): Promise<T> =>
  guarded(apiGet<T>(withQuery(path, query)));
export const post = <T = void>(path: string, body?: unknown): Promise<T> =>
  guarded(apiSend<T>('POST', `${BASE}${path}`, body));
export const patch = <T = void>(path: string, body: unknown): Promise<T> =>
  guarded(apiSend<T>('PATCH', `${BASE}${path}`, body));
