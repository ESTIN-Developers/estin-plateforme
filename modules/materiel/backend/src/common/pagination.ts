import { rules } from './validation.js';

export const PAGE_SIZE = 20;

/** Forme des listes, alignée sur celle du référentiel de P2 (ADR-0004). */
export interface Page<T> {
  data: T[];
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export const pageRule = rules.optional(rules.integer(1, 100_000));

export const skipTake = (page = 1) => ({ skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });

export const toPage = <T>(data: T[], totalItems: number, page = 1): Page<T> => ({
  data,
  pagination: {
    page,
    pageSize: PAGE_SIZE,
    totalItems,
    totalPages: Math.ceil(totalItems / PAGE_SIZE),
  },
});

/** Joker de LIKE neutralisé : Prisma n'échappe pas `%` et `_` dans `contains`. */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');
