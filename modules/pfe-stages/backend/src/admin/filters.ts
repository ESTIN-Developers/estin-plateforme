import type { FieldError } from '@estin/shell-errors';
import { DOCUMENT_TYPES } from '../documents/pfe-file.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PUBLIC_STATUSES } from '../subjects/subject-rules.js';

/** Paramètres d'une requête de suivi ; absent ou vide : pas de filtre. */
export type Filters<K extends string> = Partial<Record<K, string>>;

/** Un paramètre répété (`?domain=a&domain=b`) arrive en tableau : il est ignoré. */
export function textParams<K extends string>(
  raw: Record<string, unknown>,
  names: readonly K[],
): Filters<K> {
  const params: Filters<K> = {};
  for (const name of names) {
    const value = raw[name];
    if (typeof value === 'string') params[name] = value;
  }
  return params;
}

export const invalidFilter = (field: string): FieldError => ({
  path: `query.${field}`,
  rule: 'NOT_ALLOWED',
  message: 'Ce filtre est invalide.',
});

/** Une erreur par filtre renseigné que son contrôle refuse. */
export function filterErrors<K extends string>(
  query: Filters<K>,
  checks: Partial<Record<K, (value: string) => boolean>>,
): FieldError[] {
  return Object.keys(checks).flatMap((name) => {
    const field = name as K;
    const value = query[field];
    return !value || checks[field]?.(value) ? [] : [invalidFilter(field)];
  });
}

export const oneOf = (allowed: readonly string[]) => (value: string) => allowed.includes(value);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

/** Sujets d'une année, ouverts à une spécialité si elle est donnée (PFE-33). */
export const subjectsOf = (
  academicYear: string,
  specialty?: string | null,
): Prisma.SubjectWhereInput => ({
  academicYear,
  ...(specialty ? { specialties: { has: specialty } } : {}),
});

/** Parmi eux, ceux qui offrent des places : validés ou complets. */
export const offeredSubjectsOf = (academicYear: string, specialty?: string | null) => ({
  ...subjectsOf(academicYear, specialty),
  status: { in: [...PUBLIC_STATUSES] },
});

/** Ce que la scolarité surveille (PFE-17) ; une candidature retirée ne compte pas. */
export const SUBJECT_PROBLEMS = {
  no_application: { applications: { none: { status: { not: 'withdrawn' } } } },
  no_assignment: { assignments: { none: { status: 'active' } } },
} satisfies Record<string, Prisma.SubjectWhereInput>;

/** Affectations dont toutes les pièces sont déposées, au sens de `missingDocuments`. */
export const COMPLETE_FILE = {
  AND: DOCUMENT_TYPES.map((type) => ({ documents: { some: { type } } })),
} satisfies Prisma.AssignmentWhereInput;
