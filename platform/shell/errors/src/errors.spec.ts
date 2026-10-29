import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import {
  ERROR_CATALOGUE,
  ERROR_CODE_PATTERN,
  ErrorCode,
  isApiErrorBody,
  moduleErrorCode,
} from './index.js';

const packageRoot = join(import.meta.dirname, '..');
const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(join(packageRoot, file), 'utf8'));

const validate = new Ajv2020({ allErrors: true }).compile(readJson('error.schema.json') as object);

describe('error.schema.json', () => {
  const examples = readdirSync(join(packageRoot, 'examples')).filter((f) => f.endsWith('.json'));

  it.each(examples)("l'exemple %s est conforme au schéma", (file) => {
    const valid = validate(readJson(join('examples', file)));
    expect(validate.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
  });

  it('refuse un code en minuscules et un champ inconnu', () => {
    expect(validate({ code: 'not_found', message: 'x' })).toBe(false);
    expect(validate({ code: 'RESOURCE_NOT_FOUND', message: 'x', stack: '...' })).toBe(false);
  });

  it('refuse une erreur de validation sans champ', () => {
    expect(validate({ code: 'VALIDATION_FAILED', message: 'x', detail: { fields: [] } })).toBe(
      false,
    );
    expect(validate({ code: 'VALIDATION_FAILED', message: 'x' })).toBe(false);
  });

  it('refuse une erreur interne qui révèle autre chose que requestId', () => {
    expect(
      validate({
        code: 'INTERNAL_ERROR',
        message: 'x',
        detail: { requestId: 'c0a8012e-7f3b', stack: 'Error: ...' },
      }),
    ).toBe(false);
  });
});

describe('catalogue', () => {
  it('catalogue.json est identique au catalogue TypeScript', () => {
    const published = readJson('catalogue.json') as { codes: unknown };
    expect(published.codes).toEqual(ERROR_CATALOGUE);
  });

  it('chaque code respecte le motif et est unique', () => {
    const codes = ERROR_CATALOGUE.map((e) => e.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(ERROR_CODE_PATTERN);
  });

  it('réserve les codes AUTH_* à P1', () => {
    const auth = ERROR_CATALOGUE.filter((e) => e.code.startsWith('AUTH_'));
    expect(auth.map((e) => e.code)).toEqual([
      'AUTH_TOKEN_MISSING',
      'AUTH_TOKEN_INVALID',
      'AUTH_TOKEN_EXPIRED',
      'AUTH_FORBIDDEN',
    ]);
    expect(auth.every((e) => e.owner === 'P1')).toBe(true);
  });

  it('expose les codes comme constantes', () => {
    expect(ErrorCode.VALIDATION_FAILED).toBe('VALIDATION_FAILED');
  });
});

describe('moduleErrorCode', () => {
  it('préfixe le code par l’identifiant du module', () => {
    expect(moduleErrorCode('emploi-du-temps', 'SLOT_TAKEN')).toBe('EMPLOI_DU_TEMPS_SLOT_TAKEN');
  });

  it('refuse une cause invalide', () => {
    expect(() => moduleErrorCode('stages', 'offre expirée')).toThrow();
  });
});

describe('isApiErrorBody', () => {
  it('reconnaît un corps d’erreur', () => {
    expect(isApiErrorBody({ code: 'INTERNAL_ERROR', message: 'x' })).toBe(true);
    expect(isApiErrorBody({ message: 'x' })).toBe(false);
    expect(isApiErrorBody(null)).toBe(false);
  });
});
