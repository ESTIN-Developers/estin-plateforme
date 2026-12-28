import type { PlatformRole } from '@estin/identity-core';

/** Adresse de l'API NestJS hôte vue depuis le serveur de la coque. */
export const DEFAULT_IDENTITY_API_URL = 'http://localhost:3333/api/v1';

/** Rôles attribuables (A1-02, liste provisoire). Miroir de `ASSIGNABLE_ROLES` de l'API. */
export const ASSIGNABLE_ROLES = ['student', 'teacher', 'administration'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

/** Compte renvoyé par `/api/v1/identity/accounts` (voir contracts/identity.openapi.yaml). */
export interface AccountView {
  personId: string;
  firstName: string;
  lastName: string;
  email: string;
  role: AssignableRole | null;
  roles: PlatformRole[];
  departmentId: string | null;
  enabled: boolean;
  passwordChangeRequired: boolean;
  createdAt: string | null;
}

export interface AccountPageView {
  items: AccountView[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AccountRolesView {
  personId: string;
  roles: PlatformRole[];
}

export interface NewAccountInput {
  personId: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  departmentId?: string | null;
}

export interface AccountChangesInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  role?: string;
  enabled?: boolean;
}

/** Erreur de l'API au format commun `{ code, message, detail }`. */
export class AccountsApiError extends Error {
  override name = 'AccountsApiError';

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
  }

  /** Erreurs par champ (`VALIDATION_FAILED`, ou `RESOURCE_CONFLICT` avec `detail.field`). */
  get fieldErrors(): Record<string, string> {
    const detail = this.detail as
      { fields?: { path: string; message: string }[]; field?: string } | undefined;
    if (Array.isArray(detail?.fields)) {
      return Object.fromEntries(detail.fields.map((f) => [f.path, f.message]));
    }
    if (typeof detail?.field === 'string') {
      return { [detail.field]: this.message };
    }
    return {};
  }
}

export interface AccountsApiOptions {
  baseUrl: string;
  accessToken: string;
  fetch?: typeof fetch;
}

/** Client de l'API des comptes, utilisé par le serveur de la coque (jamais par le navigateur). */
export function createAccountsApi(options: AccountsApiOptions) {
  const fetchFn = options.fetch ?? fetch;
  const base = options.baseUrl.replace(/\/+$/, '');

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetchFn(`${base}/identity/accounts${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${options.accessToken}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        cache: 'no-store',
      });
    } catch {
      throw new AccountsApiError(
        503,
        'SERVICE_UNAVAILABLE',
        'Le service est momentanément indisponible. Réessayez plus tard.',
      );
    }
    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const error = payload as { code?: string; message?: string; detail?: unknown } | undefined;
      throw new AccountsApiError(
        response.status,
        error?.code ?? 'INTERNAL_ERROR',
        error?.message ?? 'Une erreur inattendue est survenue.',
        error?.detail,
      );
    }
    return payload as T;
  }

  return {
    list(params: { q?: string; page?: number; pageSize?: number } = {}) {
      const query = new URLSearchParams();
      if (params.q) query.set('q', params.q);
      if (params.page) query.set('page', String(params.page));
      if (params.pageSize) query.set('pageSize', String(params.pageSize));
      const suffix = query.size > 0 ? `?${query}` : '';
      return call<AccountPageView>('GET', suffix);
    },
    get(personId: string) {
      return call<AccountView>('GET', `/${encodeURIComponent(personId)}`);
    },
    create(input: NewAccountInput) {
      return call<{ account: AccountView; temporaryPassword: string }>('POST', '', input);
    },
    update(personId: string, changes: AccountChangesInput) {
      return call<AccountView>('PATCH', `/${encodeURIComponent(personId)}`, changes);
    },
    updateRoles(personId: string, roles: readonly PlatformRole[]) {
      return call<AccountRolesView>('PUT', `/${encodeURIComponent(personId)}/roles`, { roles });
    },
  };
}

export type AccountsApi = ReturnType<typeof createAccountsApi>;
