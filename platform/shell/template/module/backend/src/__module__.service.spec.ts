import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { __Module__Service } from './__module__.service.js';

describe('__Module__Service', () => {
  const service = new __Module__Service();

  it('présente le module', () => {
    expect(service.getStatus()).toEqual({
      module: '__module__',
      label: '__MODULE_LABEL__',
      message: 'Bonjour depuis le module __MODULE_LABEL__ !',
    });
  });

  it('salue une personne par son nom', () => {
    expect(service.greet('  Amina ')).toEqual({ message: 'Bonjour Amina !' });
  });

  it('refuse un nom trop court avec VALIDATION_FAILED', () => {
    try {
      service.greet('A');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      const exception = error as ApiException;
      expect(exception.getStatus()).toBe(422);
      expect(exception.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        detail: { fields: [{ path: 'name', rule: 'MIN_LENGTH' }] },
      });
    }
  });
});
