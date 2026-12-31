import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { IdPipe, QueryPipe, rules, validateBody } from './validation.js';

const fieldsOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    const { body } = error as ApiException;
    return (body.detail as { fields: { path: string; rule: string }[] }).fields.map(
      ({ path, rule }) => `${path} ${rule}`,
    );
  }
  return [];
};

describe('validation', () => {
  it('refuse les champs manquants, inconnus, trop longs ou avec un caractère de contrôle', () => {
    const body = { name: rules.text(5), note: rules.nullable(rules.text(20)) };
    expect(fieldsOf(() => validateBody(body, { note: null }))).toEqual(['name REQUIRED']);
    expect(fieldsOf(() => validateBody(body, { name: '   ', note: '' }))).toEqual([
      'name REQUIRED',
    ]);
    expect(fieldsOf(() => validateBody(body, { name: 'abcdef', note: null, admin: true }))).toEqual(
      ['name MAX_LENGTH', 'admin NOT_ALLOWED'],
    );
    expect(fieldsOf(() => validateBody(body, { name: 'a\u0000', note: null }))).toEqual([
      'name FORMAT',
    ]);
    expect(validateBody(body, { name: ' ab ', note: '' })).toEqual({ name: 'ab', note: null });
  });

  it('accepte un entier borné et refuse décimal, texte et valeur hors bornes', () => {
    const quantity = rules.integer(0);
    expect(quantity(0)).toEqual({ ok: true, value: 0 });
    for (const value of [-5, 1.5, '3', NaN, 3_000_000_000]) {
      expect(quantity(value).ok, String(value)).toBe(false);
    }
  });

  it('refuse un jour impossible ou futur', () => {
    const past = rules.pastDay(() => '2026-12-27');
    expect(past('2026-12-27').ok).toBe(true);
    expect(past('2026-12-28')).toMatchObject({ ok: false, rule: 'MAXIMUM' });
    expect(past('2026-02-30')).toMatchObject({ ok: false, rule: 'FORMAT' });
  });

  it('convertit les paramètres de requête et ignore les valeurs vides', () => {
    const pipe = new QueryPipe<{ page?: number | undefined; low?: boolean | undefined }>(
      { page: rules.optional(rules.integer(1)), low: rules.optional(rules.boolean) },
      ['page'],
      ['low'],
    );
    expect(pipe.transform({ page: '2', low: 'true' })).toEqual({ page: 2, low: true });
    expect(pipe.transform({ page: '', low: '' })).toEqual({});
    expect(fieldsOf(() => pipe.transform({ page: '0', low: 'oui' }))).toEqual([
      'query.page MINIMUM',
      'query.low TYPE',
    ]);
  });

  it('répond 404 à un identifiant qui ne peut rien désigner', () => {
    expect(() => new IdPipe().transform("1' OR '1'='1")).toThrow(ApiException);
  });
});
