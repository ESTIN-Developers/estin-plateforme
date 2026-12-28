import { Injectable, Logger } from '@nestjs/common';
import type {
  Level,
  Room as P2Room,
  RoomType,
  Student as P2Student,
  StudentStatus,
  Teacher as P2Teacher,
} from '@estin/core-data-contracts';
import { currentCallerToken } from './caller-token.js';

/** Personne du référentiel (étudiant ou enseignant), pour l'affichage uniquement : jamais stockée. */
export type Person = { id: string; firstName: string; lastName: string; email: string | null };

/** Enseignant : la personne, plus son département et ses domaines (contrôles des sujets). */
export type Teacher = Person & { departmentId: string; domains: string[] };

/** Salle du référentiel. */
export type Room = { id: string; label: string; capacity: number | null };

/** Filtres de la liste des salles (paramètres `type` et `minCapacity` de P2). */
export type RoomFilter = { type?: RoomType; minCapacity?: number };

/** Filtres de la liste des étudiants (paramètres `level`, `cohortId` et `status` de P2). */
export type StudentFilter = { level?: Level; cohortId?: string; status?: StudentStatus };

/**
 * Fiche étudiant : la personne, plus ce dont le module a besoin pour ses règles (promotion, niveau,
 * année universitaire et statut d'inscription : R46).
 */
export type Student = Person & {
  registrationNumber: string;
  cohortId: string;
  groupId: string | null;
  level: Level;
  departmentId: string;
  academicYearId: string;
  status: StudentStatus;
};

/**
 * Résultat de la recherche d'UN identifiant, quand il faut distinguer « inconnu » de « P2 ne répond
 * pas » (par exemple avant d'enregistrer une décision sur cet identifiant) : `found` (la fiche),
 * `unknown` (P2 a répondu sans elle, ou préfixe qu'il ne sert pas) ou `unreachable` (P2 injoignable
 * ou en erreur).
 */
export type Lookup<T> =
  { status: 'found'; value: T } | { status: 'unknown' } | { status: 'unreachable' };

/** Maquette Prism du référentiel (Docker Compose de P3, profil `referentiel`). */
export const CORE_DATA_URL_DEFAULT = 'http://localhost:4010';

/** Lecture groupée `?ids=` : 100 identifiants au plus par appel (contrat de P2). */
export const REFERENTIEL_BATCH_SIZE = 100;

/** Listes (salles, étudiants, enseignants) : au plus 50 pages de 100 (au-delà, la liste est tronquée, avec un avertissement). */
const MAX_LIST_PAGES = 50;

/** Au-delà, l'appel est abandonné : l'écran s'affiche avec des noms `null` plutôt que d'attendre. */
const REFERENTIEL_TIMEOUT_MS = 5_000;

const CORE_DATA_API = '/api/v1/core-data';

/**
 * Préfixes des identifiants du référentiel (ADR-0004) que le client sait résoudre. Tout autre
 * identifiant (`adm-…`, `tst-…`, `pro-…`…) donne `null` sans appel : P2 n'a pas de ressource pour lui.
 * Partagés avec FakeReferentiel, qui suit le même routage.
 */
export const REFERENTIEL_ID_PREFIXES = {
  student: 'etu-',
  teacher: 'ens-',
  room: 'sal-',
} as const;

/** Identifiant qu'accepte `getPeople` (étudiant ou enseignant). */
export const isPersonId = (id: string): boolean =>
  id.startsWith(REFERENTIEL_ID_PREFIXES.student) || id.startsWith(REFERENTIEL_ID_PREFIXES.teacher);
/** Identifiant qu'accepte `getTeachers`. */
export const isTeacherId = (id: string): boolean => id.startsWith(REFERENTIEL_ID_PREFIXES.teacher);
/** Identifiant qu'accepte `getStudent`. */
export const isStudentId = (id: string): boolean => id.startsWith(REFERENTIEL_ID_PREFIXES.student);
/** Identifiant qu'accepte `getRooms`. */
export const isRoomId = (id: string): boolean => id.startsWith(REFERENTIEL_ID_PREFIXES.room);

/** Ressource de P2 qui sert chaque préfixe de personne. */
const PEOPLE_RESOURCES = [
  { prefix: REFERENTIEL_ID_PREFIXES.student, resource: 'students' },
  { prefix: REFERENTIEL_ID_PREFIXES.teacher, resource: 'teachers' },
] as const;

type Fetched = { status: number; body: unknown } | { error: string };

/**
 * Client de lecture du référentiel (P2 — noyau de données),
 * contrat : platform/core-data/contracts/referentiel.openapi.yaml.
 *
 * - Base : `CORE_DATA_URL`, sinon http://localhost:4010.
 * - Relaie le jeton de l'appelant (voir caller-token.ts) : P2 applique sa propre portée.
 * - Lectures groupées par lots de 100 (`?ids=`), lots en parallèle.
 * - Ne lève jamais : un identifiant inconnu donne `null` ; si P2 ne répond pas ou répond en erreur,
 *   les identifiants concernés donnent `null`, avec un seul avertissement par appel du client.
 *   Les écrans du module s'affichent donc toujours, avec `person: null` au pire.
 * - `adm-…` et tout autre préfixe : `null`, sans appel (P2 n'expose pas le personnel administratif).
 */
@Injectable()
export class ReferentielClient {
  private readonly logger = new Logger('ReferentielClient');
  private readonly baseUrl = (process.env['CORE_DATA_URL'] ?? CORE_DATA_URL_DEFAULT).replace(
    /\/+$/,
    '',
  );

  /** Étudiants (`etu-…`) et enseignants (`ens-…`), mélangés ; chaque identifiant demandé est une clé. */
  async getPeople(ids: string[]): Promise<Map<string, Person | null>> {
    const wanted = distinct(ids);
    const people = new Map<string, Person | null>(wanted.map((id) => [id, null]));
    const failures = await Promise.all(
      PEOPLE_RESOURCES.map(({ prefix, resource }) =>
        this.lookup<P2Student | P2Teacher, Person>(
          resource,
          wanted.filter((id) => id.startsWith(prefix)),
          toPerson,
          people,
        ),
      ),
    );
    this.warnOnFailure('personnes non résolues', failures.flat());
    return people;
  }

  /** Enseignants (`ens-…`) avec leurs domaines ; chaque identifiant demandé est une clé. */
  async getTeachers(ids: string[]): Promise<Map<string, Teacher | null>> {
    const wanted = distinct(ids);
    const teachers = new Map<string, Teacher | null>(wanted.map((id) => [id, null]));
    const failures = await this.lookup<P2Teacher, Teacher>(
      'teachers',
      wanted.filter(isTeacherId),
      toTeacher,
      teachers,
    );
    this.warnOnFailure('enseignants non résolus', failures);
    return teachers;
  }

  /** Salles (`sal-…`) ; chaque identifiant demandé est une clé. */
  async getRooms(ids: string[]): Promise<Map<string, Room | null>> {
    const wanted = distinct(ids);
    const rooms = new Map<string, Room | null>(wanted.map((id) => [id, null]));
    const failures = await this.lookup<P2Room, Room>(
      'rooms',
      wanted.filter(isRoomId),
      toRoom,
      rooms,
    );
    this.warnOnFailure('salles non résolues', failures);
    return rooms;
  }

  /** Un enseignant (`ens-…`) : trouvé, inconnu de P2, ou P2 injoignable (un avertissement). */
  async findTeacher(id: string): Promise<Lookup<Teacher>> {
    return this.findOne<P2Teacher, Teacher>('teachers', id, isTeacherId, toTeacher, 'enseignant');
  }

  /** Une salle (`sal-…`) : trouvée, inconnue de P2, ou P2 injoignable (un avertissement). */
  async findRoom(id: string): Promise<Lookup<Room>> {
    return this.findOne<P2Room, Room>('rooms', id, isRoomId, toRoom, 'salle');
  }

  /**
   * Fiches étudiants (`etu-…`) : la personne, plus le matricule, la promotion, le niveau… ; chaque
   * identifiant demandé est une clé. Même lecture groupée que `getPeople` (P2 la refuse à un jeton
   * `student` : tout `null`).
   */
  async getStudents(ids: string[]): Promise<Map<string, Student | null>> {
    const wanted = distinct(ids);
    const students = new Map<string, Student | null>(wanted.map((id) => [id, null]));
    const failures = await this.lookup<P2Student, Student>(
      'students',
      wanted.filter(isStudentId),
      toStudent,
      students,
    );
    this.warnOnFailure('fiches étudiants non résolues', failures);
    return students;
  }

  /**
   * Salles en service du référentiel (`GET /rooms?active=true`), toutes les pages lues (100 par page).
   * `null` si P2 ne répond pas ou répond en erreur sur l'une des pages (un seul avertissement).
   */
  async listRooms(filter: RoomFilter = {}): Promise<Room[] | null> {
    const query: Record<string, string> = { active: 'true' };
    if (filter.type !== undefined) query['type'] = filter.type;
    if (filter.minCapacity !== undefined) query['minCapacity'] = String(filter.minCapacity);
    return this.listAll<P2Room, Room>('rooms', query, toRoom, 'salles');
  }

  /**
   * Enseignants en activité du référentiel (`GET /teachers?active=true`), toutes les pages lues (100
   * par page). `null` si P2 ne répond pas ou répond en erreur sur l'une des pages (un seul avertissement).
   */
  async listTeachers(): Promise<Teacher[] | null> {
    return this.listAll<P2Teacher, Teacher>(
      'teachers',
      { active: 'true' },
      toTeacher,
      'enseignants',
    );
  }

  /**
   * Étudiants du référentiel (`GET /students`, année universitaire en cours, défaut de P2), toutes les
   * pages lues (100 par page). `null` si P2 ne répond pas ou répond en erreur sur l'une des pages
   * (un seul avertissement) — notamment avec un jeton `student`, à qui P2 refuse la liste (403).
   */
  async listStudents(filter: StudentFilter = {}): Promise<Student[] | null> {
    const query: Record<string, string> = {};
    if (filter.level !== undefined) query['level'] = filter.level;
    if (filter.cohortId !== undefined) query['cohortId'] = filter.cohortId;
    if (filter.status !== undefined) query['status'] = filter.status;
    return this.listAll<P2Student, Student>('students', query, toStudent, 'étudiants');
  }

  /** Fiche d'un étudiant (`etu-…`), `null` s'il est inconnu ou si P2 ne répond pas. */
  async getStudent(id: string): Promise<Student | null> {
    const student = await this.findStudent(id);
    return student.status === 'found' ? student.value : null;
  }

  /**
   * Un étudiant (`etu-…`, `GET /students/{id}` : un jeton `student` lit sa propre fiche) : trouvé,
   * inconnu de P2 (404, ou autre préfixe, sans appel), ou P2 injoignable (un avertissement).
   */
  async findStudent(id: string): Promise<Lookup<Student>> {
    if (!isStudentId(id)) return { status: 'unknown' };
    const fetched = await this.get(() => `${CORE_DATA_API}/students/${encodeURIComponent(id)}`);
    if ('status' in fetched && fetched.status === 404) return { status: 'unknown' };
    if ('status' in fetched && fetched.status === 200 && isRecord(fetched.body)) {
      return { status: 'found', value: toStudent(fetched.body as P2Student) };
    }
    this.warnOnFailure('fiche étudiant non résolue', [describeFailure('students', fetched)]);
    return { status: 'unreachable' };
  }

  /**
   * Identifiant de l'année universitaire en cours (`GET /academic-years?status=current`, ouvert à
   * tous les rôles) : trouvé, aucune année en cours (`unknown`), ou P2 injoignable (un avertissement).
   */
  async findCurrentAcademicYear(): Promise<Lookup<string>> {
    const fetched = await this.get(() => `${CORE_DATA_API}/academic-years?status=current`);
    const data =
      'status' in fetched && fetched.status === 200 && isRecord(fetched.body)
        ? fetched.body['data']
        : undefined;
    if (!Array.isArray(data)) {
      this.warnOnFailure('année universitaire en cours non lue', [
        describeFailure('academic-years', fetched),
      ]);
      return { status: 'unreachable' };
    }
    const current = data.find(
      (year) => isRecord(year) && year['status'] === 'current' && typeof year['id'] === 'string',
    ) as { id: string } | undefined;
    return current ? { status: 'found', value: current.id } : { status: 'unknown' };
  }

  /**
   * Toutes les pages d'une liste de P2 (`query` + `page`, `pageSize=100`), au plus MAX_LIST_PAGES ;
   * `null` (un avertissement) dès qu'une page manque ou ne suit pas `{ data, pagination }`.
   */
  private async listAll<T extends { id: string }, R>(
    resource: 'rooms' | 'students' | 'teachers',
    query: Record<string, string>,
    map: (item: T) => R,
    label: string,
  ): Promise<R[] | null> {
    const items: R[] = [];
    for (let page = 1; page <= MAX_LIST_PAGES; page += 1) {
      const fetched = await this.get(() => {
        const params = new URLSearchParams({
          ...query,
          page: String(page),
          pageSize: String(REFERENTIEL_BATCH_SIZE),
        });
        return `${CORE_DATA_API}/${resource}?${params.toString()}`;
      });
      const body =
        'status' in fetched && fetched.status === 200 && isRecord(fetched.body)
          ? fetched.body
          : undefined;
      const data = body?.['data'];
      if (!Array.isArray(data)) {
        this.warnOnFailure(`liste des ${label} non lue`, [describeFailure(resource, fetched)]);
        return null;
      }
      for (const item of data) {
        if (isRecord(item) && typeof item['id'] === 'string') items.push(map(item as T));
      }
      const pagination = body?.['pagination'];
      const totalPages = isRecord(pagination) ? Number(pagination['totalPages']) : page;
      if (data.length === 0 || !(page < totalPages)) return items;
    }
    this.warnOnFailure(`liste des ${label} tronquée`, [
      `${resource} : plus de ${MAX_LIST_PAGES * REFERENTIEL_BATCH_SIZE} éléments`,
    ]);
    return items;
  }

  /** Recherche d'un identifiant par la même lecture groupée que `getTeachers`/`getRooms`, échec exposé. */
  private async findOne<T extends { id: string }, R>(
    resource: 'teachers' | 'rooms',
    id: string,
    resolvable: (id: string) => boolean,
    map: (item: T) => R,
    label: string,
  ): Promise<Lookup<R>> {
    if (!resolvable(id)) return { status: 'unknown' };
    const found = new Map<string, R | null>([[id, null]]);
    const failures = await this.lookup<T, R>(resource, [id], map, found);
    if (failures.length > 0) {
      this.warnOnFailure(`${label} non vérifié(e)`, failures);
      return { status: 'unreachable' };
    }
    const value = found.get(id) ?? null;
    return value === null ? { status: 'unknown' } : { status: 'found', value };
  }

  /**
   * Résout `ids` par lots sur une ressource de liste de P2 et remplit `into`.
   * Renvoie la description des lots en échec (vide si tout a répondu).
   */
  private async lookup<T extends { id: string }, R>(
    resource: 'students' | 'teachers' | 'rooms',
    ids: string[],
    map: (item: T) => R,
    into: Map<string, R | null>,
  ): Promise<string[]> {
    const batches = chunk(ids, REFERENTIEL_BATCH_SIZE).map(async (batch) => {
      // `ids` en liste séparée par des virgules (style form, explode: false) ; une page contient tout le lot.
      const fetched = await this.get(
        () =>
          `${CORE_DATA_API}/${resource}?ids=${batch.map(encodeURIComponent).join(',')}` +
          `&pageSize=${REFERENTIEL_BATCH_SIZE}`,
      );
      const data =
        'status' in fetched && fetched.status === 200 && isRecord(fetched.body)
          ? fetched.body['data']
          : undefined;
      if (!Array.isArray(data)) return describeFailure(resource, fetched);
      for (const item of data) {
        const id = isRecord(item) ? item['id'] : undefined;
        if (typeof id === 'string' && into.has(id)) into.set(id, map(item as T));
      }
      return undefined;
    });
    return (await Promise.all(batches)).filter((failure) => failure !== undefined);
  }

  /** `path` est construit dans le `try` : un identifiant mal formé (URIError) devient un échec, pas une exception. */
  private async get(path: () => string): Promise<Fetched> {
    const token = currentCallerToken();
    try {
      const response = await fetch(`${this.baseUrl}${path()}`, {
        headers: {
          accept: 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(REFERENTIEL_TIMEOUT_MS),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return { status: response.status, body: undefined };
      }
      return { status: response.status, body: (await response.json()) as unknown };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  private warnOnFailure(what: string, failures: string[]): void {
    if (failures.length === 0) return;
    this.logger.warn(
      `Référentiel (P2) injoignable ou en erreur, ${what} (null) : ` +
        [...new Set(failures)].join(' ; '),
    );
  }
}

function toPerson(item: P2Student | P2Teacher): Person {
  return {
    id: item.id,
    firstName: item.firstName,
    lastName: item.lastName,
    email: item.institutionalEmail ?? null,
  };
}

function toTeacher(item: P2Teacher): Teacher {
  return {
    ...toPerson(item),
    departmentId: item.departmentId,
    domains: Array.isArray(item.domains) ? item.domains : [],
  };
}

function toRoom(item: P2Room): Room {
  return { id: item.id, label: item.label, capacity: item.capacity ?? null };
}

function toStudent(item: P2Student): Student {
  return {
    ...toPerson(item),
    registrationNumber: item.registrationNumber,
    cohortId: item.cohortId,
    groupId: item.groupId ?? null,
    level: item.level,
    departmentId: item.departmentId,
    academicYearId: item.academicYearId,
    status: item.status,
  };
}

function describeFailure(resource: string, fetched: Fetched): string {
  if ('error' in fetched) return `${resource} : ${fetched.error}`;
  return fetched.status === 200
    ? `${resource} : réponse inattendue`
    : `${resource} : HTTP ${fetched.status}`;
}

function distinct(ids: string[]): string[] {
  return [...new Set(ids.filter((id) => typeof id === 'string' && id !== ''))];
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
