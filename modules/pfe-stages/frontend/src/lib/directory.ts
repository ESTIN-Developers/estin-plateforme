'use client';

import { apiGet } from '@estin/shell-ui';
import { useApi } from './use-api';
import type { Person, Room } from './use-names';

interface Page<T> {
  data: T[];
  pagination: { totalPages: number };
}

/** Toutes les pages d'une liste du référentiel. */
async function readAll<T>(path: string): Promise<T[]> {
  const first = await apiGet<Page<T>>(`${path}&page=1`);
  const others = await Promise.all(
    Array.from({ length: first.pagination.totalPages - 1 }, (_, index) =>
      apiGet<Page<T>>(`${path}&page=${index + 2}`),
    ),
  );
  return [first, ...others].flatMap((page) => page.data);
}

const ACTIVE = 'active=true&pageSize=100';

export const useActiveTeachers = () =>
  useApi<Person[]>(`/api/v1/core-data/teachers?${ACTIVE}`, readAll<Person>);

export const useActiveRooms = () =>
  useApi<Room[]>(`/api/v1/core-data/rooms?${ACTIVE}`, readAll<Room>);
