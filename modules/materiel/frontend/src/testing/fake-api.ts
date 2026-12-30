import { vi } from 'vitest';
import type { LabRole, Permission } from '../types';

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}
type Reply = unknown | ((call: Call) => unknown);

/** Réponse d'erreur au format commun. */
export class Refusal {
  constructor(
    readonly status: number,
    readonly body: { code: string; message: string; detail?: unknown },
  ) {}
}

const PERMISSIONS: Record<LabRole, Permission[]> = (() => {
  const guest: Permission[] = ['viewEquipment', 'viewComponents'];
  const associate: Permission[] = [...guest, 'reportAnomalies', 'declareRequests'];
  const permanent: Permission[] = [...associate, 'borrowComponents'];
  const team_lead: Permission[] = [
    ...permanent,
    'manageEquipment',
    'viewEquipmentHistory',
    'manageComponents',
    'decideRequests',
    'manageMaintenance',
  ];
  return {
    guest,
    associate,
    permanent,
    team_lead,
    admin: [...team_lead, 'manageMembers', 'viewJournal'],
  };
})();

/**
 * API simulée au niveau de `fetch` : les pages, le client de la coque et la répartition des erreurs
 * tournent pour de vrai. Une route non prévue fait échouer l'appel (404 explicite).
 */
export function fakeApi(role: LabRole, replies: Record<string, Reply>): Call[] {
  const calls: Call[] = [];
  const all: Record<string, Reply> = {
    'GET /me': {
      personId: 'ens-0010',
      name: 'Meriem Lounis',
      role,
      permissions: PERMISSIONS[role],
    },
    ...replies,
  };
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, 'http://localhost');
    const call: Call = {
      method: init.method ?? 'GET',
      path: url.pathname.replace('/api/v1/materiel', ''),
      query: url.searchParams,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const key = `${call.method} ${call.path}`;
    const reply = all[key];
    const value =
      key in all
        ? typeof reply === 'function'
          ? (reply as (call: Call) => unknown)(call)
          : reply
        : new Refusal(404, { code: 'ROUTE_NOT_FOUND', message: `Route non prévue : ${key}` });
    if (value instanceof Refusal) return Response.json(value.body, { status: value.status });
    return value === undefined ? new Response(null, { status: 204 }) : Response.json(value);
  });
  return calls;
}

export const pageOf = <T>(data: T[], totalItems = data.length, page = 1) => ({
  data,
  pagination: { page, pageSize: 20, totalItems, totalPages: Math.ceil(totalItems / 20) },
});
