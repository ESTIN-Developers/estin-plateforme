import type { PipeTransform } from '@nestjs/common';
import { ErrorCode, type FieldError } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';

/**
 * Validation des entrées au format commun : 422 `VALIDATION_FAILED`, `detail.fields`, messages en
 * français. Chemins : `designation` (corps), `query.page` (requête), `path.id` (chemin).
 * `class-validator` n'est pas utilisé : il crée une seconde variante de `@nestjs/common` dans
 * l'espace pnpm (constat du module PFE, demande faite à P3).
 */
type Result<T> = { ok: true; value: T } | { ok: false; rule: string; message: string };
export type Check<T> = (value: unknown) => Result<T>;
export type Rules<T> = { [K in keyof T]-?: Check<T[K]> };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(rule: string, message: string): Result<T> => ({ ok: false, rule, message });
const absent = (value: unknown) => value === undefined || value === null || value === '';

const REQUIRED = 'Ce champ est obligatoire.';
const MAX_INT = 2_147_483_647;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Personnes du référentiel (ADR-0004) et comptes techniques de P1. */
export const PERSON_ID = /^(etu|ens|adm|tst)-\d{4}$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export const isDay = (value: string): boolean => {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

export const rules = {
  text:
    (max: number, options: { min?: number; multiline?: boolean; required?: string } = {}) =>
    (value: unknown): Result<string> => {
      if (value === undefined || value === null) {
        return fail('REQUIRED', options.required ?? REQUIRED);
      }
      if (typeof value !== 'string') return fail('TYPE', 'Un texte est attendu.');
      const text = value.trim();
      if (text === '') return fail('REQUIRED', options.required ?? REQUIRED);
      if (CONTROL.test(text) || (!options.multiline && /[\t\r\n]/.test(text))) {
        return fail('FORMAT', 'Le texte contient un caractère non autorisé.');
      }
      if (text.length < (options.min ?? 1)) {
        return fail('MIN_LENGTH', `Saisissez au moins ${options.min} caractères.`);
      }
      if (text.length > max) return fail('MAX_LENGTH', `Saisissez au plus ${max} caractères.`);
      return ok(text);
    },

  integer:
    (min: number, max = MAX_INT, message?: string) =>
    (value: unknown): Result<number> => {
      if (absent(value)) return fail('REQUIRED', REQUIRED);
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
        return fail('TYPE', 'Saisissez un nombre entier.');
      }
      if (value < min) {
        return fail('MINIMUM', message ?? `La valeur doit être supérieure ou égale à ${min}.`);
      }
      if (value > max) return fail('MAXIMUM', `La valeur doit être inférieure ou égale à ${max}.`);
      return ok(value);
    },

  boolean: (value: unknown): Result<boolean> =>
    typeof value === 'boolean' ? ok(value) : fail('TYPE', 'La valeur doit être vraie ou fausse.'),

  oneOf:
    <const V extends string>(
      values: readonly V[],
      message = 'Choisissez une valeur de la liste.',
    ) =>
    (value: unknown): Result<V> => {
      if (absent(value)) return fail('REQUIRED', message);
      return (values as readonly unknown[]).includes(value)
        ? ok(value as V)
        : fail('NOT_ALLOWED', message);
    },

  uuid:
    (message = 'Choisissez une valeur de la liste.') =>
    (value: unknown): Result<string> => {
      if (absent(value)) return fail('REQUIRED', message);
      return typeof value === 'string' && UUID.test(value)
        ? ok(value.toLowerCase())
        : fail('FORMAT', message);
    },

  personId: (value: unknown): Result<string> => {
    if (absent(value)) return fail('REQUIRED', REQUIRED);
    const id = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return PERSON_ID.test(id)
      ? ok(id)
      : fail('FORMAT', "L'identifiant a la forme etu-0001, ens-0001 ou adm-0001.");
  },

  day: (value: unknown): Result<string> => {
    if (absent(value)) return fail('REQUIRED', REQUIRED);
    return typeof value === 'string' && isDay(value)
      ? ok(value)
      : fail('FORMAT', 'Saisissez une date valide.');
  },

  /** Jour qui n'est pas après aujourd'hui (fuseau du laboratoire). */
  pastDay:
    (today: () => string) =>
    (value: unknown): Result<string> => {
      const day = rules.day(value);
      if (!day.ok) return day;
      return day.value > today() ? fail('MAXIMUM', 'La date ne peut pas être dans le futur.') : day;
    },

  /** Absent ou vide : non fourni. */
  optional:
    <T>(check: Check<T>): Check<T | undefined> =>
    (value) =>
      value === undefined ? ok(undefined) : check(value),

  /** Vide ou `null` : champ effacé. */
  nullable:
    <T>(check: Check<T>): Check<T | null> =>
    (value) =>
      value === null || value === '' ? ok(null) : check(value),
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const validationFailed = (...fields: FieldError[]): ApiException =>
  ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, { fields });

export const fieldError = (path: string, message: string, rule = 'NOT_ALLOWED'): ApiException =>
  validationFailed({ path, rule, message });

function check<T>(expected: Rules<T>, input: Record<string, unknown>, prefix: string) {
  const fields: FieldError[] = [];
  const output: Record<string, unknown> = {};
  for (const [name, rule] of Object.entries(expected) as [string, Check<unknown>][]) {
    const result = rule(input[name]);
    if (!result.ok) {
      fields.push({ path: prefix + name, rule: result.rule, message: result.message });
    } else if (result.value !== undefined) output[name] = result.value;
  }
  return { fields, output: output as T };
}

/** Corps JSON : tout champ inconnu est refusé. */
export function validateBody<T>(expected: Rules<T>, body: unknown): T {
  const input = isRecord(body) ? body : {};
  const { fields, output } = check(expected, input, '');
  for (const name of Object.keys(input)) {
    if (!Object.hasOwn(expected, name)) {
      fields.push({
        path: name,
        rule: 'NOT_ALLOWED',
        message: `Le champ ${name} n'est pas admis.`,
      });
    }
  }
  if (fields.length > 0) throw validationFailed(...fields);
  return output;
}

export class BodyPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly expected: Rules<T>) {}
  transform(value: unknown): T {
    return validateBody(this.expected, value);
  }
}

/** Paramètres de requête : une valeur vide vaut « non fournie » ; entiers et booléens convertis. */
export class QueryPipe<T> implements PipeTransform<unknown, T> {
  constructor(
    private readonly expected: Rules<T>,
    private readonly numbers: readonly (keyof T & string)[] = [],
    private readonly booleans: readonly (keyof T & string)[] = [],
  ) {}

  transform(value: unknown): T {
    const input: Record<string, unknown> = {};
    for (const [name, raw] of Object.entries(isRecord(value) ? value : {})) {
      if (raw === '') continue;
      if ((this.numbers as readonly string[]).includes(name) && /^-?\d+$/.test(String(raw))) {
        input[name] = Number(raw);
      } else if ((this.booleans as readonly string[]).includes(name)) {
        input[name] = raw === 'true' ? true : raw === 'false' ? false : raw;
      } else input[name] = raw;
    }
    const { fields, output } = check(this.expected, input, 'query.');
    if (fields.length > 0) throw validationFailed(...fields);
    return output;
  }
}

/** Identifiant UUID d'un chemin ; toute autre forme ne désigne rien : 404, sans requête en base. */
export class IdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (UUID.test(value)) return value.toLowerCase();
    throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND);
  }
}

export class PersonIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const result = rules.personId(value);
    if (result.ok) return result.value;
    throw fieldError('path.personId', result.message, result.rule);
  }
}
