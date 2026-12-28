import {
  PLATFORM_ROLES,
  canonicalRoles,
  isPlatformRole,
  type PlatformRole,
} from '@estin/identity-core';
import { ASSIGNABLE_ROLES, primaryRole, type Account } from './account.js';
import {
  AccountConflictError,
  AccountNotFoundError,
  DirectoryUnavailableError,
  type AccountChanges,
  type AccountDirectory,
  type NewAccount,
} from './account-directory.js';

export interface KeycloakDirectoryOptions {
  /** Adresse de Keycloak, sans le realm : `http://localhost:8080`. */
  baseUrl: string;
  realm: string;
  /** Client confidentiel à compte de service (rôles `view-users`, `query-users`, `manage-users`). */
  clientId: string;
  /** Secret du client : variable d'environnement, jamais dans le code. */
  clientSecret: string | undefined;
  /** Client qui porte les rôles applicatifs. */
  rolesClientId: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

interface UserRepresentation {
  id: string;
  username: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  enabled: boolean;
  emailVerified?: boolean;
  createdTimestamp?: number;
  requiredActions?: string[];
  attributes?: Record<string, string[]>;
  [key: string]: unknown;
}

interface RoleRepresentation {
  id: string;
  name: string;
  [key: string]: unknown;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`HTTP ${status}`);
  }
}

/**
 * Annuaire adossé à l'API d'administration de Keycloak (realm `estin`).
 * Authentification par compte de service (`client_credentials`), jeton mis en cache.
 */
export class KeycloakAccountDirectory implements AccountDirectory {
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly adminBase: string;
  private token: { value: string; expiresAt: number } | undefined;
  private rolesClientUuid: string | undefined;
  private readonly roleCache = new Map<string, RoleRepresentation>();

  constructor(private readonly options: KeycloakDirectoryOptions) {
    this.fetchFn = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.adminBase = `${options.baseUrl.replace(/\/+$/, '')}/admin/realms/${options.realm}`;
  }

  async list({ search, offset, limit }: { search: string; offset: number; limit: number }) {
    const query: Record<string, string> = {
      first: String(offset),
      max: String(limit),
      briefRepresentation: 'false',
    };
    const countQuery: Record<string, string> = {};
    if (search) {
      query['search'] = search;
      countQuery['search'] = search;
    }
    const [users, total] = await Promise.all([
      this.json<UserRepresentation[]>('GET', '/users', { query }),
      this.json<number>('GET', '/users/count', { query: countQuery }),
    ]);
    // Les comptes techniques (compte de service) n'ont pas de person_id : ils ne sont pas listés.
    const people = users.filter((u) => personIdOf(u));
    const items = await Promise.all(people.map((u) => this.toAccount(u)));
    return { items, total: Math.max(total - (users.length - people.length), items.length) };
  }

  async findByPersonId(personId: string) {
    const user = await this.findUser(personId);
    return user && this.toAccount(user);
  }

  async findByEmail(email: string) {
    const users = await this.json<UserRepresentation[]>('GET', '/users', {
      query: { email, exact: 'true', briefRepresentation: 'false' },
    });
    const user = users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    return user && this.toAccount(user);
  }

  async create(input: NewAccount) {
    const representation = {
      username: input.personId,
      email: input.email,
      emailVerified: true,
      firstName: input.firstName,
      lastName: input.lastName,
      enabled: true,
      attributes: {
        person_id: [input.personId],
        ...(input.departmentId ? { department_id: [input.departmentId] } : {}),
      },
      credentials: [{ type: 'password', value: input.temporaryPassword, temporary: true }],
      requiredActions: ['UPDATE_PASSWORD'],
    };
    try {
      await this.send('POST', '/users', { body: representation });
    } catch (error) {
      throw this.conflict(error, input);
    }
    const user = await this.findUser(input.personId);
    if (!user) {
      throw new DirectoryUnavailableError('Compte créé mais introuvable dans Keycloak.');
    }
    await this.replacePrimaryRole(user.id, input.role);
    return this.toAccount(user);
  }

  async update(personId: string, changes: AccountChanges) {
    const user = await this.findUser(personId);
    if (!user) {
      throw new AccountNotFoundError(personId);
    }
    const representationChanged =
      changes.firstName !== undefined ||
      changes.lastName !== undefined ||
      changes.email !== undefined ||
      changes.enabled !== undefined;
    if (representationChanged) {
      // PUT avec la représentation complète : Keycloak efface les attributs absents.
      const updated: UserRepresentation = {
        ...user,
        ...(changes.firstName !== undefined ? { firstName: changes.firstName } : {}),
        ...(changes.lastName !== undefined ? { lastName: changes.lastName } : {}),
        ...(changes.email !== undefined ? { email: changes.email, emailVerified: true } : {}),
        ...(changes.enabled !== undefined ? { enabled: changes.enabled } : {}),
      };
      try {
        await this.send('PUT', `/users/${encodeURIComponent(user.id)}`, { body: updated });
      } catch (error) {
        throw this.conflict(error, { email: changes.email ?? '' });
      }
    }
    if (changes.role !== undefined) {
      await this.replacePrimaryRole(user.id, changes.role);
    }
    const fresh = await this.findUser(personId);
    if (!fresh) {
      throw new AccountNotFoundError(personId);
    }
    return this.toAccount(fresh);
  }

  async setRoles(personId: string, roles: readonly PlatformRole[]) {
    const user = await this.findUser(personId);
    if (!user) {
      throw new AccountNotFoundError(personId);
    }
    const client = await this.rolesClient();
    const path = `/users/${encodeURIComponent(user.id)}/role-mappings/clients/${client}`;
    const current = await this.json<RoleRepresentation[]>('GET', path);
    const desired = new Set<PlatformRole>(canonicalRoles(roles));
    const currentNames = new Set(current.map((role) => role.name));
    // Retirez d'abord (principe du moindre privilège), puis ajoutez ce qui manque.
    const toRemove = current.filter((role) => isPlatformRole(role.name) && !desired.has(role.name));
    if (toRemove.length > 0) {
      await this.send('DELETE', path, { body: toRemove });
    }
    const toAdd = [...desired].filter((role) => !currentNames.has(role));
    if (toAdd.length > 0) {
      await this.send('POST', path, {
        body: await Promise.all(toAdd.map((role) => this.role(role))),
      });
    }
    const fresh = await this.findUser(personId);
    if (!fresh) {
      throw new AccountNotFoundError(personId);
    }
    return this.toAccount(fresh);
  }

  async countEnabledAccountsWithRole(role: PlatformRole): Promise<number> {
    const client = await this.rolesClient();
    const pageSize = 100;
    let count = 0;
    for (let first = 0; ; first += pageSize) {
      const users = await this.json<UserRepresentation[]>(
        'GET',
        `/clients/${encodeURIComponent(client)}/roles/${encodeURIComponent(role)}/users`,
        { query: { first: String(first), max: String(pageSize), briefRepresentation: 'false' } },
      );
      count += users.filter((user) => user.enabled && personIdOf(user)).length;
      if (users.length < pageSize) {
        return count;
      }
    }
  }

  async endSessions(personId: string) {
    const user = await this.findUser(personId);
    if (!user) {
      throw new AccountNotFoundError(personId);
    }
    await this.send('POST', `/users/${encodeURIComponent(user.id)}/logout`);
  }

  // --- Keycloak ---

  private async findUser(personId: string): Promise<UserRepresentation | undefined> {
    const users = await this.json<UserRepresentation[]>('GET', '/users', {
      query: { q: `person_id:${personId}`, exact: 'true', briefRepresentation: 'false' },
    });
    return users.find((u) => personIdOf(u) === personId);
  }

  private async toAccount(user: UserRepresentation): Promise<Account> {
    const roles = await this.rolesOf(user.id);
    return {
      personId: personIdOf(user) ?? user.username,
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      email: user.email ?? '',
      role: primaryRole(roles),
      roles,
      departmentId: user.attributes?.['department_id']?.[0] ?? null,
      enabled: user.enabled,
      passwordChangeRequired: (user.requiredActions ?? []).includes('UPDATE_PASSWORD'),
      createdAt:
        typeof user.createdTimestamp === 'number'
          ? new Date(user.createdTimestamp).toISOString()
          : null,
    };
  }

  private async rolesOf(userId: string): Promise<PlatformRole[]> {
    const client = await this.rolesClient();
    const mappings = await this.json<RoleRepresentation[]>(
      'GET',
      `/users/${encodeURIComponent(userId)}/role-mappings/clients/${client}`,
    );
    const names = new Set(mappings.map((r) => r.name).filter(isPlatformRole));
    return PLATFORM_ROLES.filter((role) => names.has(role));
  }

  /**
   * Retire les rôles principaux actuels et pose le nouveau ; conserve `department-head`.
   * Si `department-head` est conservé, `teacher` l'est aussi (invariant A1-03).
   */
  private async replacePrimaryRole(userId: string, role: string): Promise<void> {
    const client = await this.rolesClient();
    const path = `/users/${encodeURIComponent(userId)}/role-mappings/clients/${client}`;
    const current = await this.json<RoleRepresentation[]>('GET', path);
    const currentNames = new Set(current.map((r) => r.name));
    const desired = new Set<string>([role]);
    if (currentNames.has('department-head')) {
      desired.add('teacher');
    }
    const toRemove = current.filter(
      (r) => (ASSIGNABLE_ROLES as readonly string[]).includes(r.name) && !desired.has(r.name),
    );
    if (toRemove.length > 0) {
      await this.send('DELETE', path, { body: toRemove });
    }
    const toAdd = [...desired].filter((name) => !currentNames.has(name));
    if (toAdd.length > 0) {
      await this.send('POST', path, {
        body: await Promise.all(toAdd.map((name) => this.role(name))),
      });
    }
  }

  private async rolesClient(): Promise<string> {
    if (!this.rolesClientUuid) {
      const clients = await this.json<{ id: string; clientId: string }[]>('GET', '/clients', {
        query: { clientId: this.options.rolesClientId },
      });
      const client = clients.find((c) => c.clientId === this.options.rolesClientId);
      if (!client) {
        throw new DirectoryUnavailableError(
          `Client ${this.options.rolesClientId} absent du realm ${this.options.realm}.`,
        );
      }
      this.rolesClientUuid = client.id;
    }
    return this.rolesClientUuid;
  }

  private async role(name: string): Promise<RoleRepresentation> {
    let role = this.roleCache.get(name);
    if (!role) {
      role = await this.json<RoleRepresentation>(
        'GET',
        `/clients/${await this.rolesClient()}/roles/${encodeURIComponent(name)}`,
      );
      this.roleCache.set(name, role);
    }
    return role;
  }

  private conflict(error: unknown, input: { email: string; personId?: string }): Error {
    if (error instanceof HttpError && error.status === 409) {
      const message = error.body.toLowerCase();
      return new AccountConflictError(
        input.personId && message.includes('username') ? 'personId' : 'email',
      );
    }
    return error instanceof Error ? error : new Error(String(error));
  }

  // --- HTTP ---

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) {
      return this.token.value;
    }
    if (!this.options.clientSecret) {
      throw new DirectoryUnavailableError(
        "IDENTITY_ADMIN_CLIENT_SECRET n'est pas défini : gestion des comptes indisponible.",
      );
    }
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/realms/${this.options.realm}/protocol/openid-connect/token`;
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: this.options.clientId,
          client_secret: this.options.clientSecret,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new DirectoryUnavailableError(`Keycloak injoignable : ${String(error)}`);
    }
    if (!response.ok) {
      throw new DirectoryUnavailableError(
        `Jeton du compte de service refusé (HTTP ${response.status}).`,
      );
    }
    const body = (await response.json()) as { access_token: string; expires_in?: number };
    this.token = {
      value: body.access_token,
      expiresAt: Date.now() + Math.max(0, (body.expires_in ?? 60) - 30) * 1000,
    };
    return this.token.value;
  }

  private async send(
    method: string,
    path: string,
    init: { query?: Record<string, string>; body?: unknown } = {},
    retried = false,
  ): Promise<Response> {
    const url = new URL(`${this.adminBase}${path}`);
    for (const [key, value] of Object.entries(init.query ?? {})) {
      url.searchParams.set(key, value);
    }
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method,
        headers: {
          Authorization: `Bearer ${await this.accessToken()}`,
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof DirectoryUnavailableError) throw error;
      throw new DirectoryUnavailableError(`Keycloak injoignable : ${String(error)}`);
    }
    if (response.status === 401 && !retried) {
      this.token = undefined;
      return this.send(method, path, init, true);
    }
    if (response.status === 404) {
      throw new AccountNotFoundError(path);
    }
    if (response.status === 409) {
      throw new HttpError(409, await response.text());
    }
    if (!response.ok) {
      throw new DirectoryUnavailableError(`Keycloak ${method} ${path} : HTTP ${response.status}`);
    }
    return response;
  }

  private async json<T>(
    method: string,
    path: string,
    init: { query?: Record<string, string>; body?: unknown } = {},
  ): Promise<T> {
    return (await (await this.send(method, path, init)).json()) as T;
  }
}

function personIdOf(user: UserRepresentation): string | undefined {
  return user.attributes?.['person_id']?.[0];
}
