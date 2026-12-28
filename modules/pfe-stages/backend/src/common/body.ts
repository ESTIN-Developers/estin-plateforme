import type { FieldError } from '@estin/shell-errors';
import { validationFailed } from './errors.js';

/**
 * Lecture d'un corps JSON : vérifie les types et refuse les champs inconnus. Les règles métier
 * (longueurs, valeurs permises) restent dans chaque fonctionnalité.
 */
export class BodyReader {
  readonly errors: FieldError[] = [];
  private readonly body: Record<string, unknown>;

  constructor(body: unknown, allowed: readonly string[]) {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw validationFailed([
        { path: '', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
      ]);
    }
    this.body = body as Record<string, unknown>;
    for (const key of Object.keys(this.body)) {
      if (!allowed.includes(key)) {
        this.errors.push({ path: key, rule: 'NOT_ALLOWED', message: 'Ce champ est inconnu.' });
      }
    }
  }

  /** Texte sans espaces autour ; '' si absent. */
  text(path: string): string {
    const value = this.body[path];
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value.trim();
    this.typeError(path, 'Ce champ doit être un texte.');
    return '';
  }

  integer(path: string, fallback: number): number {
    const value = this.body[path];
    if (value === undefined || value === null) return fallback;
    if (typeof value === 'number' && Number.isInteger(value)) return value;
    this.typeError(path, 'Ce champ doit être un nombre entier.');
    return fallback;
  }

  /** Liste de textes, sans les vides. */
  texts(path: string): string[] {
    const value = this.body[path];
    if (value === undefined || value === null) return [];
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      return value.map((item) => item.trim()).filter((item) => item !== '');
    }
    this.typeError(path, 'Ce champ doit être une liste de textes.');
    return [];
  }

  /** À appeler après la lecture : lève les erreurs de type. */
  done(): void {
    if (this.errors.length > 0) throw validationFailed(this.errors);
  }

  private typeError(path: string, message: string): void {
    this.errors.push({ path, rule: 'TYPE', message });
  }
}
