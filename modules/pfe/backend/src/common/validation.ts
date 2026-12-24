import type { PipeTransform } from '@nestjs/common';
import { ErrorCode, type FieldError, type FieldRule } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';

/**
 * Validation des corps, des paramètres de requête et des paramètres de chemin du module, au format
 * commun de P3 : 422 `VALIDATION_FAILED`, `detail.fields = [{ path, rule, message }]`, messages en
 * français. Chemins : `title` (corps), `query.page` (requête), `path.ref` (chemin).
 *
 * Les règles des anciens DTO (`class-validator`, branche `code`) sont reprises champ par champ, avec
 * leurs messages. `class-validator` lui-même n'est pas utilisé : ajouté au paquet, il crée une seconde
 * variante de `@nestjs/common` (pair facultatif) et casse l'injection de dépendances avec P1/P3.
 * Les textes sont débarrassés de leurs espaces de début et de fin (ancien `Transform(nettoyer)`).
 *
 * @example
 * const SLOT_RULES = { date: rules.date('Saisissez la date au format AAAA-MM-JJ.') } satisfies BodyRules<SlotInput>;
 * create(@Body(new BodyPipe(SLOT_RULES)) input: SlotInput) { … }
 *
 * const LIST_RULES = {
 *   page: rules.optional(rules.integer({ min: 1, max: 100_000 }, 'La page commence à 1.'), 1),
 *   q: rules.optional(rules.string({ max: 100 }, 'La recherche fait 100 caractères au maximum.')),
 * } satisfies BodyRules<ListQuery>;
 * list(@Query(new QueryPipe(LIST_RULES)) query: ListQuery) { … }
 */

/**
 * Résultat d'une règle. `fields` (liste d'objets, `rules.objectList`) : les erreurs des éléments, à
 * la place de celle du champ, chemins relatifs au champ (`[0].key`) ; `rule` et `message` sont
 * alors ceux de la première.
 */
export type CheckResult<T> =
  | { ok: true; value: T }
  | { ok: false; rule: FieldRule | (string & {}); message: string; fields?: FieldError[] };

/**
 * Règle d'un champ. `expects: 'number'` : dans une requête (`QueryPipe`), le texte reçu est d'abord
 * converti en nombre s'il s'écrit comme un entier.
 */
export type FieldCheck<T> = ((value: unknown) => CheckResult<T>) & { readonly expects?: 'number' };

/**
 * Une règle par champ du corps (ou de la requête) ; dans un corps, tout autre champ est refusé
 * (NOT_ALLOWED). Champ facultatif : `rules.optional(…)` ; un champ absent reste absent de la sortie.
 */
export type BodyRules<T> = { [K in keyof T]-?: FieldCheck<T[K]> };

const ok = <T>(value: T) => ({ ok: true as const, value });
const fail = (rule: FieldRule | (string & {}), message: string) => ({
  ok: false as const,
  rule,
  message,
});
const missing = (value: unknown) => value === undefined || value === null;
/** Garde l'indication `expects` d'une règle enveloppée (optional, nullable). */
const like = <T>(check: FieldCheck<unknown>, wrapped: (value: unknown) => CheckResult<T>) =>
  Object.assign(wrapped, check.expects ? { expects: check.expects } : {}) as FieldCheck<T>;

/** Années 1000 à 9999 : PostgreSQL refuse l'an 0. */
const DATE_PATTERN = /^[1-9]\d{3}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const POSITIVE_INT_PATTERN = /^[1-9]\d{0,9}$/;
/** Entier écrit en texte (paramètre de requête). */
const INTEGER_TEXT_PATTERN = /^-?\d+$/;
/** Nombre décimal écrit en texte, point décimal (la virgule est d'abord remplacée). */
const DECIMAL_TEXT_PATTERN = /^-?\d+(\.\d+)?$/;
/** Plus grand identifiant d'une colonne `Int` (PostgreSQL integer). */
const MAX_INT_ID = 2_147_483_647;

/**
 * Caractère de contrôle refusé dans un texte (LOG-2) : PostgreSQL refuse l'octet nul dans une colonne
 * `text` (une 500 sinon), et aucun autre ne sert dans un formulaire.
 */
export const CONTROL_CHARACTER_MESSAGE =
  'Le texte contient un caractère non autorisé (caractère de contrôle).';
/** Saut de ligne ou tabulation dans un texte sur une ligne (titre, recherche, cote…). */
export const LINE_BREAK_MESSAGE =
  'Ce texte tient sur une ligne : retirez les sauts de ligne et les tabulations.';

/** Tabulation, saut de ligne, retour chariot : admis dans un texte sur plusieurs lignes. */
const LAYOUT_CODES = new Set([0x09, 0x0a, 0x0d]);

/**
 * Message du premier caractère de contrôle de `text` (U+0000 à U+001F, U+007F), `undefined` s'il
 * n'y en a pas ; `multiline` admet la tabulation, le saut de ligne et le retour chariot.
 */
function controlCharacterMessage(text: string, multiline: boolean): string | undefined {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) continue;
    if (!LAYOUT_CODES.has(code)) return CONTROL_CHARACTER_MESSAGE;
    if (!multiline) return LINE_BREAK_MESSAGE;
  }
  return undefined;
}

/** Jour du calendrier « AAAA-MM-JJ » qui existe (ni 30 février, ni mois 13). */
const isCalendarDay = (value: string): boolean => {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

export const rules = {
  /** Date « AAAA-MM-JJ » (ancien `IsISO8601({ strict: true })`). */
  date:
    (message: string): FieldCheck<string> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', message);
      return typeof value === 'string' && isCalendarDay(value)
        ? ok(value)
        : fail('FORMAT', message);
    },

  /** Heure « HH:MM » (ancien `Matches(HEURE)`). */
  time:
    (message: string): FieldCheck<string> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', message);
      return typeof value === 'string' && TIME_PATTERN.test(value)
        ? ok(value)
        : fail('FORMAT', message);
    },

  /** Entier borné (anciens `IsInt`, `Min`, `Max`) ; un message par règle, sinon `message`. */
  integer: (
    bounds: { min: number; max: number },
    message: string,
    messages: { min?: string; max?: string } = {},
  ): FieldCheck<number> =>
    Object.assign(
      (value: unknown): CheckResult<number> => {
        if (missing(value)) return fail('REQUIRED', message);
        if (typeof value !== 'number' || !Number.isInteger(value)) return fail('TYPE', message);
        if (value < bounds.min) return fail('MINIMUM', messages.min ?? message);
        if (value > bounds.max) return fail('MAXIMUM', messages.max ?? message);
        return ok(value);
      },
      { expects: 'number' as const },
    ),

  /**
   * Nombre décimal borné (anciens `IsNumber({ maxDecimalPlaces })`, `Min`, `Max` et le `Transform` des
   * notes) : nombre d'un corps JSON, ou texte d'un formulaire multipart écrit avec un point ou une
   * virgule (« 15,5 »), espaces retirés. Absent ou texte vide → REQUIRED ; illisible → TYPE ; plus de
   * `places` décimales → FORMAT ; hors bornes → MINIMUM, MAXIMUM.
   */
  decimal:
    (bounds: { min: number; max: number; places: number }, message: string): FieldCheck<number> =>
    (value) => {
      const text = typeof value === 'string' ? value.trim().replace(',', '.') : undefined;
      if (missing(value) || text === '') return fail('REQUIRED', message);
      let number: number;
      if (typeof value === 'number') number = value;
      else if (text !== undefined && DECIMAL_TEXT_PATTERN.test(text)) number = Number(text);
      else return fail('TYPE', message);
      if (!Number.isFinite(number)) return fail('TYPE', message);
      const scaled = number * 10 ** bounds.places;
      if (Math.abs(scaled - Math.round(scaled)) > 1e-6) return fail('FORMAT', message);
      if (number < bounds.min) return fail('MINIMUM', message);
      if (number > bounds.max) return fail('MAXIMUM', message);
      return ok(number);
    },

  /** Booléen (ancien `IsBoolean`). */
  boolean:
    (message: string): FieldCheck<boolean> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', message);
      return typeof value === 'boolean' ? ok(value) : fail('TYPE', message);
    },

  /**
   * Texte, débarrassé de ses espaces de début et de fin, sans caractère de contrôle (FORMAT ;
   * `multiline` admet tabulation, saut de ligne et retour chariot), puis borné en longueur (anciens
   * `IsString`, `MinLength`, `MaxLength`) ; un message par règle, sinon `message`. Sans `min`, `''`
   * est accepté.
   */
  string:
    (
      bounds: { min?: number; max: number; multiline?: boolean },
      message: string,
      messages: { min?: string; max?: string } = {},
    ): FieldCheck<string> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', message);
      if (typeof value !== 'string') return fail('TYPE', message);
      const text = value.trim();
      const control = controlCharacterMessage(text, bounds.multiline === true);
      if (control !== undefined) return fail('FORMAT', control);
      if (text.length < (bounds.min ?? 0)) return fail('MIN_LENGTH', messages.min ?? message);
      if (text.length > bounds.max) return fail('MAX_LENGTH', messages.max ?? message);
      return ok(text);
    },

  /**
   * Case à cocher (ancien `Transform` + `IsBoolean` d'un champ de formulaire) : booléen d'un corps
   * JSON, ou texte d'un formulaire multipart, `true`/`on` (cochée) et `false` (décochée) ; sinon TYPE.
   */
  flag:
    (message: string): FieldCheck<boolean> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', message);
      if (value === true || value === 'true' || value === 'on') return ok(true);
      if (value === false || value === 'false') return ok(false);
      return fail('TYPE', message);
    },

  /** Une valeur parmi `values` (ancien `IsIn`), sinon NOT_ALLOWED. */
  oneOf:
    <const V extends string>(values: readonly V[], message: string): FieldCheck<V> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', message);
      return typeof value === 'string' && (values as readonly string[]).includes(value)
        ? ok(value as V)
        : fail('NOT_ALLOWED', message);
    },

  /**
   * Texte au format `pattern` (ancien `Matches`), débarrassé de ses espaces de début et de fin :
   * REQUIRED, TYPE, sinon FORMAT. Le motif fixe aussi la longueur (ancré par `^…$`).
   */
  matches:
    (pattern: RegExp, message: string): FieldCheck<string> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', message);
      if (typeof value !== 'string') return fail('TYPE', message);
      const text = value.trim();
      return pattern.test(text) ? ok(text) : fail('FORMAT', message);
    },

  /**
   * Liste de textes (anciens `IsArray`, `ArrayMaxSize`, `IsString({ each })`, `MaxLength({ each })`) :
   * chaque élément débarrassé de ses espaces, les éléments vides retirés (ancien `nettoyerListe`) ;
   * chaque élément tient sur une ligne, sans caractère de contrôle (FORMAT).
   */
  stringList:
    (
      bounds: { maxItems: number; maxLength: number },
      messages: { type: string; maxItems: string; itemType: string; itemMaxLength: string },
    ): FieldCheck<string[]> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', messages.type);
      if (!Array.isArray(value)) return fail('TYPE', messages.type);
      if (!value.every((item) => typeof item === 'string')) return fail('TYPE', messages.itemType);
      const items = (value as string[]).map((item) => item.trim()).filter((item) => item !== '');
      for (const item of items) {
        const control = controlCharacterMessage(item, false);
        if (control !== undefined) return fail('FORMAT', control);
      }
      if (items.length > bounds.maxItems) return fail('MAX_ITEMS', messages.maxItems);
      if (items.some((item) => item.length > bounds.maxLength)) {
        return fail('MAX_LENGTH', messages.itemMaxLength);
      }
      return ok(items);
    },

  /**
   * Champ facultatif (ancien `IsOptional`, sans `null`) : absent → `undefined`, ou `fallback` s'il
   * est donné (valeur par défaut d'un paramètre de requête) ; présent → la règle `check`.
   */
  optional: (<T>(check: FieldCheck<T>, ...fallback: [T?]) =>
    like<T | undefined>(check, (value) =>
      value === undefined ? ok(fallback[0]) : check(value),
    )) as {
    <T>(check: FieldCheck<T>): FieldCheck<T | undefined>;
    <T>(check: FieldCheck<T>, fallback: T): FieldCheck<T>;
  },

  /** Champ qui accepte `null` (« non renseigné ») ; sinon la règle `check`. */
  nullable: <T>(check: FieldCheck<T>): FieldCheck<T | null> =>
    like<T | null>(check, (value) => (value === null ? ok(null) : check(value))),

  /**
   * Liste d'objets (anciens `IsArray`, `ArrayMaxSize`, `ValidateNested({ each: true })`) : chaque
   * élément est validé comme un corps par `itemRules` (champs inconnus refusés). Pas une liste →
   * TYPE ; trop d'éléments → MAX_ITEMS ; erreurs des éléments sur `<champ>[<rang>]` (élément qui
   * n'est pas un objet, TYPE) et `<champ>[<rang>].<sous-champ>`, notation de P3 (`students[2].id`).
   */
  objectList:
    <T>(
      itemRules: BodyRules<T>,
      bounds: { maxItems: number },
      messages: { type: string; maxItems: string; itemType: string },
    ): FieldCheck<T[]> =>
    (value) => {
      if (missing(value)) return fail('REQUIRED', messages.type);
      if (!Array.isArray(value)) return fail('TYPE', messages.type);
      if (value.length > bounds.maxItems) return fail('MAX_ITEMS', messages.maxItems);
      const items: T[] = [];
      const fields: FieldError[] = [];
      (value as unknown[]).forEach((item, index) => {
        if (!isPlainObject(item)) {
          fields.push({ path: `[${index}]`, rule: 'TYPE', message: messages.itemType });
          return;
        }
        const checked = checkFields(itemRules, item);
        fields.push(
          ...checked.fields.map((field) => ({ ...field, path: `[${index}].${field.path}` })),
        );
        items.push(checked.output);
      });
      const [first] = fields;
      return first ? { ok: false, rule: first.rule, message: first.message, fields } : ok(items);
    },
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Erreurs d'un champ refusé : la sienne, ou celles de ses éléments (`rules.objectList`). */
const errorsOf = (
  path: string,
  result: { rule: string; message: string; fields?: FieldError[] },
) =>
  result.fields
    ? result.fields.map((field) => ({ ...field, path: `${path}${field.path}` }))
    : [{ path, rule: result.rule, message: result.message }];

/** Valide un objet champ par champ ; tout champ que les règles ne décrivent pas est refusé. */
function checkFields<T>(
  bodyRules: BodyRules<T>,
  input: Record<string, unknown>,
): { output: T; fields: FieldError[] } {
  const fields: FieldError[] = [];
  const output: Record<string, unknown> = {};

  for (const [path, check] of Object.entries(bodyRules) as [string, FieldCheck<unknown>][]) {
    const result = check(input[path]);
    if (!result.ok) fields.push(...errorsOf(path, result));
    else if (result.value !== undefined) output[path] = result.value;
  }
  for (const path of Object.keys(input)) {
    if (!Object.hasOwn(bodyRules, path)) {
      fields.push({ path, rule: 'NOT_ALLOWED', message: `Le champ ${path} n'est pas accepté.` });
    }
  }
  return { output: output as T, fields };
}

/** 422 VALIDATION_FAILED ; `message` : message principal (par défaut, celui du catalogue). */
export function validationFailed(fields: FieldError[], message?: string): ApiException {
  return ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, { fields }, message);
}

/** Valide un corps JSON : renvoie un objet neuf, limité aux champs des règles. */
export function validateBody<T>(bodyRules: BodyRules<T>, body: unknown): T {
  const { output, fields } = checkFields(bodyRules, isPlainObject(body) ? body : {});
  if (fields.length > 0) throw validationFailed(fields);
  return output;
}

/** `@Body(new BodyPipe(RULES))` : corps validé (422 sinon), champs inconnus refusés. */
export class BodyPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly bodyRules: BodyRules<T>) {}

  transform(value: unknown): T {
    return validateBody(this.bodyRules, value);
  }
}

/**
 * Valide les paramètres de requête (`@Query()`) : un texte qui s'écrit comme un entier est converti
 * pour les règles qui attendent un nombre (`rules.integer`) ; erreurs sur `query.<nom>` ; les
 * paramètres que les règles ne décrivent pas sont ignorés.
 */
export function validateQuery<T>(queryRules: BodyRules<T>, query: unknown): T {
  const input: Record<string, unknown> =
    typeof query === 'object' && query !== null ? (query as Record<string, unknown>) : {};
  const fields: FieldError[] = [];
  const output: Record<string, unknown> = {};

  for (const [name, check] of Object.entries(queryRules) as [string, FieldCheck<unknown>][]) {
    const raw = input[name];
    const value =
      check.expects === 'number' && typeof raw === 'string' && INTEGER_TEXT_PATTERN.test(raw)
        ? Number(raw)
        : raw;
    const result = check(value);
    if (!result.ok) fields.push(...errorsOf(`query.${name}`, result));
    else if (result.value !== undefined) output[name] = result.value;
  }

  if (fields.length > 0) throw validationFailed(fields);
  return output as T;
}

/** `@Query(new QueryPipe(RULES))` : paramètres de requête validés et convertis (422 sinon). */
export class QueryPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly queryRules: BodyRules<T>) {}

  transform(value: unknown): T {
    return validateQuery(this.queryRules, value);
  }
}

/** Identifiant entier ≥ 1 lu dans un chemin ; `undefined` s'il est mal formé ou hors des bornes. */
export function parseIdParam(value: string): number | undefined {
  if (!POSITIVE_INT_PATTERN.test(value)) return undefined;
  const id = Number(value);
  return id <= MAX_INT_ID ? id : undefined;
}

/** `@Param('slotId', new IdParamPipe('slotId'))` : entier ≥ 1, sinon 422 sur `path.slotId`. */
export class IdParamPipe implements PipeTransform<string, number> {
  constructor(
    private readonly name: string,
    private readonly message = "L'identifiant doit être un entier positif.",
  ) {}

  transform(value: string): number {
    const id = parseIdParam(value);
    if (id === undefined) {
      throw validationFailed([
        { path: `path.${this.name}`, rule: 'FORMAT', message: this.message },
      ]);
    }
    return id;
  }
}

/**
 * Forme possible d'une cote (`PFE-2027-001`, `S-0001`…) : lettres et chiffres ASCII, `-`, `_`, `.`.
 * Toute autre forme (caractère de contrôle, espace, accent…) ne peut désigner aucune cote.
 */
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * `@Param('ref', new RefParamPipe('ref', 30, 'message', 'Ce sujet n'existe pas.'))` : cote (texte)
 * d'au plus `maxLength` caractères, sinon 422 sur `path.<nom>` ; une forme qu'aucune cote ne peut
 * avoir donne 404 `notFoundMessage` (LOG-2 : jamais de requête en base, donc jamais de 500), comme
 * une cote inconnue (404 du service).
 */
export class RefParamPipe implements PipeTransform<string, string> {
  constructor(
    private readonly name: string,
    private readonly maxLength: number,
    private readonly message: string,
    private readonly notFoundMessage: string,
  ) {}

  transform(value: string): string {
    if (value.length > this.maxLength) {
      throw validationFailed([
        { path: `path.${this.name}`, rule: 'MAX_LENGTH', message: this.message },
      ]);
    }
    if (!REF_PATTERN.test(value)) {
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_NOT_FOUND,
        undefined,
        this.notFoundMessage,
      );
    }
    return value;
  }
}

/**
 * `@Param('teacherId', new PatternParamPipe('teacherId', /^ens-\d{4}$/, 'message'))` : identifiant
 * au format imposé par le contrat (`ens-NNNN`, `sal-…`), sinon 422 FORMAT sur `path.<nom>`.
 */
export class PatternParamPipe implements PipeTransform<string, string> {
  constructor(
    private readonly name: string,
    private readonly pattern: RegExp,
    private readonly message: string,
  ) {}

  transform(value: string): string {
    if (!this.pattern.test(value)) {
      throw validationFailed([
        { path: `path.${this.name}`, rule: 'FORMAT', message: this.message },
      ]);
    }
    return value;
  }
}
