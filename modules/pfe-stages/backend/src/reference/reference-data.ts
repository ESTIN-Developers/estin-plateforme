import { Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import type { Room, Student, Teacher } from '@estin/core-data-contracts';
import type { Caller } from '../common/caller.js';
import type { Specialty } from './specialties.js';

/**
 * Le référentiel (P2) ne porte pas la spécialité : elle se déduit du département.
 * TODO(P2) : aucun département ne correspond encore à « systèmes intelligents et connectés ».
 */
const SPECIALTY_BY_DEPARTMENT: Record<string, Specialty> = {
  'dep-0002': 'ai_data_science',
  'dep-0003': 'cybersecurity',
};

/** Spécialité d'un étudiant, ou `null` si son département n'en désigne aucune. */
export const specialtyOfStudent = (student: Student): Specialty | null =>
  SPECIALTY_BY_DEPARTMENT[student.departmentId] ?? null;

const TIMEOUT_MS = 5000;
const PAGE_SIZE = 100;

interface Page<T> {
  data: T[];
  pagination: { totalPages: number };
}

/**
 * Personnes et salles, lues via l'API du noyau (P2) avec le jeton de l'appelant : le noyau applique
 * ses propres règles d'accès. Une panne est une erreur 503, jamais un résultat vide.
 */
@Injectable()
export class ReferenceData {
  private readonly logger = new Logger(ReferenceData.name);

  /** Fiche d'un étudiant, `null` si inconnu. Un étudiant ne peut lire que la sienne. */
  student(caller: Caller, id: string): Promise<Student | null> {
    return this.read<Student>(caller, `/students/${encodeURIComponent(id)}`);
  }

  /**
   * Spécialité de l'étudiant qui appelle, `null` si le référentiel ne la connaît pas (il n'est alors
   * pas restreint).
   */
  async specialtyOf(caller: Caller): Promise<Specialty | null> {
    const student = await this.student(caller, caller.personId);
    return student && specialtyOfStudent(student);
  }

  /** Étudiants par identifiant ; les inconnus sont absents. Refusé aux étudiants par le noyau. */
  students(caller: Caller, ids: Iterable<string>): Promise<Map<string, Student>> {
    return this.byIds(caller, '/students', ids);
  }

  /** Étudiants inscrits cette année à un niveau (`3CS`). */
  studentsOfLevel(caller: Caller, level: string): Promise<Student[]> {
    return this.all(caller, '/students', { level });
  }

  /** Enseignants par identifiant, même inactifs ; les inconnus sont absents. */
  teachers(caller: Caller, ids: Iterable<string>): Promise<Map<string, Teacher>> {
    return this.byIdsWithInactive(caller, '/teachers', ids);
  }

  activeTeachers(caller: Caller): Promise<Teacher[]> {
    return this.all(caller, '/teachers', { active: 'true' });
  }

  /** Salle, `null` si inconnue. */
  room(caller: Caller, id: string): Promise<Room | null> {
    return this.read<Room>(caller, `/rooms/${encodeURIComponent(id)}`);
  }

  /** Salles par identifiant, même hors service ; les inconnues sont absentes. */
  rooms(caller: Caller, ids: Iterable<string>): Promise<Map<string, Room>> {
    return this.byIdsWithInactive(caller, '/rooms', ids);
  }

  /** Le noyau ne renvoie que les fiches actives, sauf demande contraire. */
  private async byIdsWithInactive<T extends { id: string }>(
    caller: Caller,
    path: string,
    ids: Iterable<string>,
  ): Promise<Map<string, T>> {
    const wanted = [...ids];
    const [active, inactive] = await Promise.all([
      this.byIds<T>(caller, path, wanted, { active: 'true' }),
      this.byIds<T>(caller, path, wanted, { active: 'false' }),
    ]);
    return new Map([...active, ...inactive]);
  }

  private async byIds<T extends { id: string }>(
    caller: Caller,
    path: string,
    ids: Iterable<string>,
    query: Record<string, string> = {},
  ): Promise<Map<string, T>> {
    const unique = [...new Set(ids)];
    const chunks: string[][] = [];
    for (let i = 0; i < unique.length; i += PAGE_SIZE) chunks.push(unique.slice(i, i + PAGE_SIZE));
    const pages = await Promise.all(
      chunks.map((chunk) => this.all<T>(caller, path, { ...query, ids: chunk.join(',') })),
    );
    return new Map(pages.flat().map((item) => [item.id, item]));
  }

  private async all<T>(caller: Caller, path: string, query: Record<string, string>): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1, totalPages = 1; page <= totalPages; page++) {
      const search = new URLSearchParams({
        ...query,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      const result = await this.read<Page<T>>(caller, `${path}?${search}`);
      if (!result) break;
      items.push(...result.data);
      totalPages = result.pagination.totalPages;
    }
    return items;
  }

  /** `null` sur 404 ; toute autre réponse d'erreur est une panne pour l'appelant (503). */
  private async read<T>(caller: Caller, path: string): Promise<T | null> {
    const base = process.env['CORE_DATA_URL'] ?? 'http://localhost:4010';
    try {
      const response = await fetch(`${base}/api/v1/core-data${path}`, {
        headers: caller.token ? { authorization: `Bearer ${caller.token}` } : {},
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as T;
    } catch (error) {
      this.logger.error(`Lecture du référentiel impossible (${path}) : ${String(error)}`);
      throw ApiException.fromCatalogue(ErrorCode.SERVICE_UNAVAILABLE);
    }
  }
}
