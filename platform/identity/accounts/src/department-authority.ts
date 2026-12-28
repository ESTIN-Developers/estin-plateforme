/**
 * Autorité de rattachement d'une personne (A1-03). Source de vérité : API du référentiel P2.
 * P1 ne lit jamais les fichiers de données de P2 et ne recopie pas la règle du chef de département.
 */
export interface PersonDepartment {
  /** Département de rattachement dans le référentiel, ou `null` si la personne n'en a pas. */
  departmentId: string | null;
  /** Vrai si P2 désigne cette personne comme `headTeacherId` de son département. */
  isDepartmentHead: boolean;
}

export interface DepartmentAuthority {
  lookup(personId: string, accessToken?: string): Promise<PersonDepartment>;
}

export const DEPARTMENT_AUTHORITY = Symbol('DEPARTMENT_AUTHORITY');

/** Référentiel P2 injoignable, non configuré ou en erreur : l'opération doit échouer fermée. */
export class DepartmentUnavailableError extends Error {
  override name = 'DepartmentUnavailableError';
}

export const DEFAULT_CORE_DATA_API_URL = 'http://localhost:4011/api/v1';

export interface CoreDataDepartmentAuthorityOptions {
  /** Base de l'API P2, incluant `/api/v1` (ex. `http://localhost:4011/api/v1`). */
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

interface CoreDataPerson {
  id: string;
  departmentId?: string | null;
}

interface CoreDataDepartment {
  id: string;
  headTeacherId?: string | null;
}

/**
 * Adaptateur HTTP de l'API du référentiel P2 (contrat `referentiel.openapi.yaml`) :
 * `GET /core-data/students/{id}`, `/core-data/teachers/{id}` et `/core-data/departments/{id}`.
 * Le jeton de l'appelant est relayé pour que P2 applique ses propres permissions.
 */
export class CoreDataDepartmentAuthority implements DepartmentAuthority {
  private readonly base: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: CoreDataDepartmentAuthorityOptions) {
    this.base = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.fetchFn = options.fetch ?? fetch;
  }

  async lookup(personId: string, accessToken?: string): Promise<PersonDepartment> {
    // Les comptes `adm-`/`tst-` n'ont pas de fiche au référentiel : pas de département ni de tête.
    if (!/^(etu|ens)-[0-9]{4}$/.test(personId)) {
      return { departmentId: null, isDepartmentHead: false };
    }
    const resource = personId.startsWith('etu-') ? 'students' : 'teachers';
    const person = await this.get<CoreDataPerson>(
      `/core-data/${resource}/${encodeURIComponent(personId)}`,
      accessToken,
    );
    if (!person) {
      return { departmentId: null, isDepartmentHead: false };
    }
    const departmentId = person.departmentId ?? null;
    if (!departmentId) {
      return { departmentId: null, isDepartmentHead: false };
    }
    const department = await this.get<CoreDataDepartment>(
      `/core-data/departments/${encodeURIComponent(departmentId)}`,
      accessToken,
    );
    return {
      departmentId,
      isDepartmentHead: department?.headTeacherId === personId,
    };
  }

  private async get<T>(path: string, accessToken?: string): Promise<T | undefined> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.base}${path}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new DepartmentUnavailableError(`Référentiel injoignable : ${String(error)}`);
    }
    if (response.status === 404) {
      return undefined;
    }
    if (!response.ok) {
      throw new DepartmentUnavailableError(`Référentiel ${path} : HTTP ${response.status}`);
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw new DepartmentUnavailableError(`Réponse invalide du référentiel sur ${path}.`);
    }
  }
}

type Env = Record<string, string | undefined>;

/** Variables : `CORE_DATA_API_URL` (défaut : maquette de données P2 sur le port 4011). */
export function resolveDepartmentAuthorityOptions(
  env: Env = process.env,
): CoreDataDepartmentAuthorityOptions {
  return {
    baseUrl: env['CORE_DATA_API_URL'] || DEFAULT_CORE_DATA_API_URL,
  };
}
