import { ApiException } from '@estin/shell-nest';
import { ErrorCode, type FieldError, type FieldRule } from '@estin/shell-errors';

/**
 * Validation des corps de requête d'écriture, sans dépendance supplémentaire.
 *
 * Le contrat impose `422 VALIDATION_FAILED` avec `detail.fields[]` (`{ path, rule, message }`).
 * Le lecteur accumule les erreurs au lieu de s'arrêter à la première : le client reçoit en une
 * seule réponse tous les champs à corriger. Les chemins sont en notation pointée
 * (`lastName`, `enrollment.cohortId`), comme le prévoit le schéma d'erreur de P3.
 */

export interface StringOptions {
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: RegExp;
  readonly patternMessage?: string;
  readonly email?: boolean;
}

export interface IntegerOptions {
  readonly min?: number;
  readonly max?: number;
  readonly required?: boolean;
}

export interface BooleanOptions {
  readonly required?: boolean;
}

export interface StringArrayOptions<T extends string = string> {
  readonly required?: boolean;
  readonly values?: readonly T[];
  readonly maxItems?: number;
  readonly itemMaxLength?: number;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function toIsoDate(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export class PayloadReader {
  readonly #body: Record<string, unknown>;
  readonly #prefix: string;
  readonly #errors: FieldError[] = [];
  readonly #validBody: boolean;

  constructor(body: unknown, allowed: readonly string[], prefix = '') {
    this.#prefix = prefix;
    this.#validBody = body !== null && typeof body === 'object' && !Array.isArray(body);
    if (!this.#validBody) {
      this.#body = {};
      this.add('', 'TYPE', 'Le corps de la requête doit être un objet JSON.');
      return;
    }
    this.#body = body as Record<string, unknown>;
    for (const key of Object.keys(this.#body)) {
      if (!allowed.includes(key)) {
        this.add(key, 'NOT_ALLOWED', `Le champ « ${key} » n'est pas autorisé.`);
      }
    }
  }

  get isEmpty(): boolean {
    return this.#validBody && Object.keys(this.#body).length === 0;
  }

  get errors(): readonly FieldError[] {
    return this.#errors;
  }

  /** Vrai si le champ est présent dans le corps, même avec la valeur `null`. */
  has(name: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.#body, name);
  }

  /** Ajoute les erreurs d'un sous-objet au lecteur courant. */
  absorb(other: PayloadReader): void {
    this.#errors.push(...other.#errors);
  }

  /** Ajoute une erreur de contrôle croisé, accumulée avec les erreurs de champ. */
  fail(name: string, rule: FieldRule, message: string): void {
    this.add(name, rule, message);
  }

  /** Exige au moins un champ (corps de `PATCH`). */
  requireNonEmpty(): void {
    if (this.isEmpty) {
      this.add('body', 'REQUIRED', 'Au moins un champ doit être fourni.');
    }
  }

  /** Lève `422` si des erreurs ont été accumulées. */
  finish(): void {
    if (this.#errors.length > 0) {
      throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, {
        fields: this.#errors,
      });
    }
  }

  requiredString(name: string, options: StringOptions = {}): string {
    const value = this.read(name);
    if (value === undefined) {
      this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      return '';
    }
    return this.stringValue(name, value, options) ?? '';
  }

  optionalString(name: string, options: StringOptions = {}): string | undefined {
    const value = this.read(name);
    if (value === undefined) {
      return undefined;
    }
    return this.stringValue(name, value, options);
  }

  requiredEnum<T extends string>(name: string, values: readonly T[]): T {
    const value = this.read(name);
    if (value === undefined) {
      this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      return values[0] as T;
    }
    return this.enumValue(name, value, values) ?? (values[0] as T);
  }

  optionalEnum<T extends string>(name: string, values: readonly T[]): T | undefined {
    const value = this.read(name);
    if (value === undefined) {
      return undefined;
    }
    return this.enumValue(name, value, values);
  }

  integer(name: string, options: IntegerOptions = {}): number | undefined {
    const value = this.read(name);
    if (value === undefined) {
      if (options.required === true) {
        this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      }
      return undefined;
    }
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      this.add(name, 'TYPE', 'Ce champ doit être un entier.');
      return undefined;
    }
    if (options.min !== undefined && value < options.min) {
      this.add(name, 'MINIMUM', `La valeur doit être supérieure ou égale à ${options.min}.`);
      return undefined;
    }
    if (options.max !== undefined && value > options.max) {
      this.add(name, 'MAXIMUM', `La valeur doit être inférieure ou égale à ${options.max}.`);
      return undefined;
    }
    return value;
  }

  boolean(name: string, options: BooleanOptions = {}): boolean | undefined {
    const value = this.read(name);
    if (value === undefined) {
      if (options.required === true) {
        this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      }
      return undefined;
    }
    if (typeof value !== 'boolean') {
      this.add(name, 'TYPE', 'Ce champ doit être un booléen.');
      return undefined;
    }
    return value;
  }

  /** Date `AAAA-MM-JJ` : réelle, entre 1900 et aujourd'hui. */
  date(name: string, options: { readonly required?: boolean } = {}): Date | undefined {
    const value = this.read(name);
    if (value === undefined) {
      if (options.required === true) {
        this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      }
      return undefined;
    }
    if (typeof value !== 'string') {
      this.add(name, 'TYPE', 'Ce champ doit être une date au format AAAA-MM-JJ.');
      return undefined;
    }
    const match = DATE_PATTERN.exec(value);
    if (match === null) {
      this.add(name, 'FORMAT', 'La date doit être au format AAAA-MM-JJ.');
      return undefined;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = utcDate(year, month, day);
    if (toIsoDate(date) !== value) {
      this.add(name, 'FORMAT', 'Cette date n’existe pas dans le calendrier.');
      return undefined;
    }
    const today = new Date();
    const todayUtc = utcDate(today.getUTCFullYear(), today.getUTCMonth() + 1, today.getUTCDate());
    if (date.getTime() > todayUtc.getTime()) {
      this.add(name, 'MAXIMUM', 'La date ne peut pas être dans le futur.');
      return undefined;
    }
    if (date.getTime() < utcDate(1900, 1, 1).getTime()) {
      this.add(name, 'MINIMUM', 'La date ne peut pas être antérieure à 1900.');
      return undefined;
    }
    return date;
  }

  stringArray<T extends string = string>(
    name: string,
    options: StringArrayOptions<T> = {},
  ): T[] | undefined {
    const value = this.read(name);
    if (value === undefined) {
      if (options.required === true) {
        this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      }
      return undefined;
    }
    if (!Array.isArray(value)) {
      this.add(name, 'TYPE', 'Ce champ doit être un tableau.');
      return undefined;
    }
    if (options.maxItems !== undefined && value.length > options.maxItems) {
      this.add(name, 'MAX_LENGTH', `${options.maxItems} valeurs au plus.`);
      return undefined;
    }
    const result: T[] = [];
    let valid = true;
    for (const [index, item] of value.entries()) {
      if (typeof item !== 'string') {
        this.add(`${name}[${index}]`, 'TYPE', 'Chaque valeur doit être une chaîne.');
        valid = false;
        continue;
      }
      const trimmed = item.trim();
      if (trimmed.length === 0) {
        this.add(`${name}[${index}]`, 'MIN_LENGTH', 'La valeur ne peut pas être vide.');
        valid = false;
        continue;
      }
      if (options.itemMaxLength !== undefined && trimmed.length > options.itemMaxLength) {
        this.add(
          `${name}[${index}]`,
          'MAX_LENGTH',
          `Chaque valeur doit contenir au plus ${options.itemMaxLength} caractères.`,
        );
        valid = false;
        continue;
      }
      if (options.values !== undefined && !options.values.includes(trimmed as T)) {
        this.add(
          `${name}[${index}]`,
          'NOT_ALLOWED',
          `Valeurs possibles : ${options.values.join(', ')}.`,
        );
        valid = false;
        continue;
      }
      result.push(trimmed as T);
    }
    if (new Set(result).size !== result.length) {
      this.add(name, 'NOT_ALLOWED', 'Les valeurs doivent être uniques.');
      valid = false;
    }
    return valid ? result : undefined;
  }

  /** Objet JSON libre (clés non restreintes), optionnel. */
  jsonObject(
    name: string,
    options: { readonly required?: boolean } = {},
  ): Record<string, unknown> | undefined {
    const value = this.read(name);
    if (value === undefined) {
      if (options.required === true) {
        this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      }
      return undefined;
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      this.add(name, 'TYPE', 'Ce champ doit être un objet JSON.');
      return undefined;
    }
    return value as Record<string, unknown>;
  }

  /** Sous-objet validé séparément, avec un chemin préfixé. */
  object(name: string, allowed: readonly string[], required = false): PayloadReader | undefined {
    const value = this.read(name);
    if (value === undefined) {
      if (required) {
        this.add(name, 'REQUIRED', 'Ce champ est obligatoire.');
      }
      return undefined;
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
      this.add(name, 'TYPE', 'Ce champ doit être un objet.');
      return undefined;
    }
    return new PayloadReader(value, allowed, this.path(name));
  }

  private read(name: string): unknown {
    return this.#body[name];
  }

  private path(name: string): string {
    if (name === '') {
      return this.#prefix;
    }
    return this.#prefix === '' ? name : `${this.#prefix}.${name}`;
  }

  private add(name: string, rule: FieldRule, message: string): void {
    this.#errors.push({ path: this.path(name), rule, message });
  }

  private stringValue(name: string, value: unknown, options: StringOptions): string | undefined {
    if (typeof value !== 'string') {
      this.add(name, 'TYPE', 'Ce champ doit être une chaîne de caractères.');
      return undefined;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      this.add(name, 'MIN_LENGTH', 'Ce champ ne peut pas être vide.');
      return undefined;
    }
    if (options.minLength !== undefined && trimmed.length < options.minLength) {
      this.add(
        name,
        'MIN_LENGTH',
        `La valeur doit contenir au moins ${options.minLength} caractères.`,
      );
      return undefined;
    }
    if (options.maxLength !== undefined && trimmed.length > options.maxLength) {
      this.add(
        name,
        'MAX_LENGTH',
        `La valeur doit contenir au plus ${options.maxLength} caractères.`,
      );
      return undefined;
    }
    if (options.pattern !== undefined && !options.pattern.test(trimmed)) {
      this.add(name, 'FORMAT', options.patternMessage ?? 'Le format est invalide.');
      return undefined;
    }
    if (options.email === true && !EMAIL_PATTERN.test(trimmed)) {
      this.add(name, 'FORMAT', 'Adresse électronique invalide.');
      return undefined;
    }
    return trimmed;
  }

  private enumValue<T extends string>(
    name: string,
    value: unknown,
    values: readonly T[],
  ): T | undefined {
    if (typeof value !== 'string' || !values.includes(value as T)) {
      this.add(name, 'NOT_ALLOWED', `Valeurs possibles : ${values.join(', ')}.`);
      return undefined;
    }
    return value as T;
  }
}
