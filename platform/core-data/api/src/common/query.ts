import type { FieldRule } from '@estin/shell-errors';
import { invalid } from './errors.js';

/** Forme de pagination imposée par le contrat (`Pagination`). */
export interface Pagination {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

/** Forme de toutes les listes paginées du contrat. */
export interface Paginated<T> {
  readonly data: T[];
  readonly pagination: Pagination;
}

/** Normalise pour la recherche `q` : minuscules, sans accents (NFD + suppression des diacritiques). */
export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Vrai si `q` est absente ou si un des champs (texte ou tableau de textes) la contient. */
export function matches(
  q: string | undefined,
  ...fields: Array<string | readonly string[] | null | undefined>
): boolean {
  if (q === undefined) {
    return true;
  }
  return fields.some((field) => {
    if (field === null || field === undefined) {
      return false;
    }
    const values = typeof field === 'string' ? [field] : field;
    return values.some((value) => normalize(value).includes(q));
  });
}

/** Dédoublonne en conservant l'ordre d'apparition (`ids=a,b,a` → `[a, b]`). */
export function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

/** Trie comme la maquette : locale française, chiffres numériques, puis identifiant croissant. */
export function sortItems<T extends { id: string }>(
  items: readonly T[],
  key: string,
  direction: 1 | -1,
): T[] {
  return [...items].sort((a, b) => {
    const left = String((a as unknown as Record<string, unknown>)[key] ?? '');
    const right = String((b as unknown as Record<string, unknown>)[key] ?? '');
    return (
      direction * left.localeCompare(right, 'fr', { numeric: true }) || a.id.localeCompare(b.id)
    );
  });
}

/** Ordonne les résultats selon la liste d'identifiants demandée (`?ids=`). */
export function orderByIds<T extends { id: string }>(
  items: readonly T[],
  ids: readonly string[],
): T[] {
  const rank = new Map(ids.map((id, index) => [id, index]));
  return [...items].sort(
    (a, b) =>
      (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

/** Découpe une page et calcule `totalItems` / `totalPages` (`0` si la liste est vide). */
export function paginate<T>(items: readonly T[], page: number, pageSize: number): Paginated<T> {
  const totalItems = items.length;
  return {
    data: items.slice((page - 1) * pageSize, page * pageSize),
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / pageSize),
    },
  };
}

/** Convertit l'objet `@Query()` de Nest (valeurs simples ou répétées) en `URLSearchParams`. */
export function toSearchParams(
  query: Record<string, string | string[] | undefined>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        params.append(name, item);
      }
    } else {
      params.set(name, value);
    }
  }
  return params;
}

interface IntOptions {
  readonly min: number;
  readonly max?: number;
  readonly def?: number;
}

interface ListOptions {
  readonly max?: number;
  readonly values?: readonly string[];
  readonly maxLength?: number;
}

/**
 * Lecteur de paramètres de requête : valide, convertit et rejette les paramètres inconnus.
 * Un seul helper pour les six ressources (P2-S2-03), afin d'éviter six comportements divergents.
 */
export class QueryReader {
  readonly #params: URLSearchParams;

  constructor(search: string | URLSearchParams, allowed: readonly string[]) {
    this.#params = typeof search === 'string' ? new URLSearchParams(search) : search;
    for (const name of new Set(this.#params.keys())) {
      if (!allowed.includes(name)) {
        invalid(`query.${name}`, 'NOT_ALLOWED', `Le paramètre « ${name} » n'est pas autorisé.`);
      }
    }
  }

  has(name: string): boolean {
    return this.#params.has(name);
  }

  raw(name: string): string | undefined {
    return this.#params.get(name) ?? undefined;
  }

  /** Chaîne bornée ; `undefined` si absente. */
  string(
    name: string,
    options: { readonly minLength?: number; readonly maxLength?: number } = {},
  ): string | undefined {
    const raw = this.raw(name);
    if (raw === undefined) {
      return undefined;
    }
    if (options.minLength !== undefined && raw.length < options.minLength) {
      invalid(
        `query.${name}`,
        'MIN_LENGTH',
        `La valeur doit contenir au moins ${options.minLength} caractères.`,
      );
    }
    if (options.maxLength !== undefined && raw.length > options.maxLength) {
      invalid(
        `query.${name}`,
        'MAX_LENGTH',
        `La valeur doit contenir au plus ${options.maxLength} caractères.`,
      );
    }
    return raw;
  }

  /** Entier borné ; `def` si absent. */
  int(name: string, options: IntOptions): number | undefined {
    const raw = this.raw(name);
    if (raw === undefined) {
      return options.def;
    }
    if (!/^-?\d+$/.test(raw)) {
      invalid(`query.${name}`, 'TYPE', 'La valeur doit être un entier.');
    }
    const value = Number(raw);
    if (value < options.min) {
      invalid(
        `query.${name}`,
        'MINIMUM',
        `La valeur doit être supérieure ou égale à ${options.min}.`,
      );
    }
    if (options.max !== undefined && value > options.max) {
      invalid(
        `query.${name}`,
        'MAXIMUM',
        `La valeur doit être comprise entre ${options.min} et ${options.max}.`,
      );
    }
    return value;
  }

  /** Booléen strict `true` / `false` ; `def` si absent. */
  bool(name: string, def: boolean | undefined): boolean | undefined {
    const raw = this.raw(name);
    if (raw === undefined) {
      return def;
    }
    if (raw !== 'true' && raw !== 'false') {
      invalid(`query.${name}`, 'TYPE', 'La valeur doit être true ou false.');
    }
    return raw === 'true';
  }

  /** Valeur d'une énumération ; `undefined` si absente. */
  enum<T extends string>(name: string, values: readonly T[]): T | undefined {
    const raw = this.raw(name);
    if (raw === undefined) {
      return undefined;
    }
    if (!(values as readonly string[]).includes(raw)) {
      invalid(`query.${name}`, 'NOT_ALLOWED', `Valeurs possibles : ${values.join(', ')}.`);
    }
    return raw as T;
  }

  /** Identifiant validé par expression régulière ; `undefined` si absent. */
  pattern(name: string, pattern: RegExp): string | undefined {
    const raw = this.raw(name);
    if (raw === undefined) {
      return undefined;
    }
    if (!pattern.test(raw)) {
      invalid(`query.${name}`, 'FORMAT', "Le format de l'identifiant est invalide.");
    }
    return raw;
  }

  /** Liste séparée par des virgules ; les valeurs vides sont ignorées. */
  list(name: string, options: ListOptions = {}): string[] | undefined {
    const raw = this.raw(name);
    if (raw === undefined) {
      return undefined;
    }
    const values = raw
      .split(',')
      .map((value) => value.trim())
      .filter((value) => value !== '');
    if (options.max !== undefined && values.length > options.max) {
      invalid(`query.${name}`, 'MAX_LENGTH', `${options.max} valeurs au plus.`);
    }
    const maxLength = options.maxLength;
    if (maxLength !== undefined && values.some((value) => value.length > maxLength)) {
      invalid(
        `query.${name}`,
        'MAX_LENGTH',
        `Chaque valeur doit contenir au plus ${maxLength} caractères.`,
      );
    }
    if (options.values !== undefined && values.some((value) => !options.values?.includes(value))) {
      invalid(`query.${name}`, 'NOT_ALLOWED', `Valeurs possibles : ${options.values.join(', ')}.`);
    }
    return values;
  }

  /** Recherche plein texte `q` : 2 à 100 caractères, normalisée. */
  q(): string | undefined {
    const raw = this.raw('q');
    if (raw === undefined) {
      return undefined;
    }
    if (raw.length < 2) {
      invalid('query.q', 'MIN_LENGTH', 'La recherche doit contenir au moins 2 caractères.');
    }
    if (raw.length > 100) {
      invalid('query.q', 'MAX_LENGTH', 'La recherche doit contenir au plus 100 caractères.');
    }
    return normalize(raw);
  }

  page(): number {
    return this.int('page', { min: 1, def: 1 }) ?? 1;
  }

  pageSize(): number {
    return this.int('pageSize', { min: 1, max: 100, def: 20 }) ?? 20;
  }

  sort<T extends string>(values: readonly T[], def: T): T {
    return this.enum('sort', values) ?? def;
  }
}

/** Règle de validation réexportée pour les tests et les helpers. */
export type { FieldRule };
