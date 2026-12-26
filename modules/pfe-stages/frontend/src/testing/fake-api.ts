import { vi } from 'vitest';
import type { Session } from '../lib/session';

export interface Call {
  /** `POST /api/v1/…` */
  route: string;
  body: unknown;
}

/**
 * Remplace `fetch` : chaque clé est une route (`GET /api/v1/…`), chaque valeur la réponse — un corps
 * JSON, `undefined` (204), une `Response`, ou une fonction qui en renvoie une. Renvoie les appels.
 */
export function fakeApi(routes: Record<string, unknown>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (path: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${path}`;
    calls.push({
      route,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body,
    });
    if (!(route in routes)) {
      return Promise.resolve(apiFailure(404, 'RESOURCE_NOT_FOUND', `Route absente : ${route}`));
    }
    const answer = routes[route];
    const value: unknown = typeof answer === 'function' ? (answer as () => unknown)() : answer;
    if (value instanceof Promise) return value;
    if (value instanceof Response) return Promise.resolve(value.clone());
    return Promise.resolve(
      value === undefined ? new Response(null, { status: 204 }) : Response.json(value),
    );
  });
  return calls;
}

export const apiFailure = (status: number, code: string, message: string, detail: unknown = null) =>
  Response.json({ code, message, detail }, { status });

export const invalidFields = (fields: Record<string, string>) =>
  apiFailure(422, 'VALIDATION_FAILED', 'La requête contient des champs invalides.', {
    fields: Object.entries(fields).map(([path, message]) => ({ path, rule: 'REQUIRED', message })),
  });

export const STUDENT: Session = { personId: 'etu-0083', name: 'Karim Ouali', roles: ['student'] };
export const TEACHER: Session = { personId: 'ens-0010', name: 'Meriem Lounis', roles: ['teacher'] };
export const OFFICE: Session = {
  personId: 'adm-0001',
  name: 'Sofiane Scolarité',
  roles: ['administration'],
};

/** Routes lues par le cadre de toute page. */
export const signedIn = (session: Session, unreadCount = 0): Record<string, unknown> => ({
  'GET /api/v1/identity/me': session,
  'GET /api/v1/pfe-stages/notifications': { items: [], unreadCount },
});
