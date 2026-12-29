import { Injectable } from '@nestjs/common';

export interface PersonSummary {
  id: string;
  fullName: string | null;
  email: string | null;
  kind: 'student' | 'teacher' | 'administration' | 'unknown';
}

export interface CoreDataRoom {
  id: string;
  code: string;
  label: string;
  building?: string;
  type?: string;
  active?: boolean;
}

export interface CoreDataDepartment {
  id: string;
  code: string;
  name: string;
}

/**
 * Client léger du référentiel ESTIN (P2, CORE_DATA_URL).
 * Ne lève jamais d'erreur 500 sur la résolution d'affichage : en cas d'indisponibilité de P2,
 * retourne les identifiants seuls avec `fullName: null`.
 */
@Injectable()
export class ReferentielService {
  private baseUrl(): string {
    return (process.env['CORE_DATA_URL'] ?? 'http://localhost:4010').replace(/\/+$/, '');
  }

  async resolvePersons(personIds: readonly string[]): Promise<Map<string, PersonSummary>> {
    const unique = [...new Set(personIds.filter((id) => Boolean(id)))];
    const map = new Map<string, PersonSummary>();
    for (const id of unique) {
      map.set(id, {
        id,
        fullName: null,
        email: null,
        kind: id.startsWith('etu-')
          ? 'student'
          : id.startsWith('ens-')
            ? 'teacher'
            : id.startsWith('adm-')
              ? 'administration'
              : 'unknown',
      });
    }
    if (unique.length === 0) return map;

    const studentIds = unique.filter((id) => id.startsWith('etu-'));
    const teacherIds = unique.filter((id) => id.startsWith('ens-'));

    await Promise.all([
      this.fetchBatch('students', studentIds, 'student', map),
      this.fetchBatch('teachers', teacherIds, 'teacher', map),
    ]);

    return map;
  }

  private async fetchBatch(
    resource: 'students' | 'teachers',
    ids: string[],
    kind: 'student' | 'teacher',
    target: Map<string, PersonSummary>,
  ): Promise<void> {
    if (ids.length === 0) return;
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      try {
        const res = await fetch(
          `${this.baseUrl()}/api/v1/core-data/${resource}?ids=${encodeURIComponent(chunk.join(','))}`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(3000) },
        );
        if (!res.ok) continue;
        const body = (await res.json()) as {
          items?: Array<{
            id?: string;
            firstName?: string;
            lastName?: string;
            email?: string;
          }>;
        };
        for (const item of body.items ?? []) {
          if (!item.id) continue;
          const fullName = [item.firstName, item.lastName].filter(Boolean).join(' ').trim() || null;
          target.set(item.id, {
            id: item.id,
            fullName,
            email: item.email ?? null,
            kind,
          });
        }
      } catch {
        // Repli gracieux : l'identifiant reste affiché sans nom.
      }
    }
  }

  async searchDirectory(query: string): Promise<PersonSummary[]> {
    const q = query.trim();
    const results: PersonSummary[] = [];
    for (const [resource, kind] of [
      ['teachers', 'teacher'],
      ['students', 'student'],
    ] as const) {
      try {
        const url = new URL(`${this.baseUrl()}/api/v1/core-data/${resource}`);
        url.searchParams.set('pageSize', '20');
        if (q) url.searchParams.set('search', q);
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) continue;
        const body = (await res.json()) as {
          items?: Array<{ id?: string; firstName?: string; lastName?: string; email?: string }>;
        };
        for (const item of body.items ?? []) {
          if (!item.id) continue;
          const fullName = [item.firstName, item.lastName].filter(Boolean).join(' ').trim() || null;
          results.push({ id: item.id, fullName, email: item.email ?? null, kind });
        }
      } catch {
        // Ignore si P2 indisponible.
      }
    }
    return results;
  }

  async listRooms(): Promise<CoreDataRoom[]> {
    try {
      const res = await fetch(`${this.baseUrl()}/api/v1/core-data/rooms?pageSize=100`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const body = (await res.json()) as { items?: CoreDataRoom[] };
      return body.items ?? [];
    } catch {
      return [];
    }
  }

  async listDepartments(): Promise<CoreDataDepartment[]> {
    try {
      const res = await fetch(`${this.baseUrl()}/api/v1/core-data/departments`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return [];
      const body = (await res.json()) as { items?: CoreDataDepartment[] };
      return body.items ?? [];
    } catch {
      return [];
    }
  }
}
