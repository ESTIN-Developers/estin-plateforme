import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { PfeIrisService } from './pfe-iris.service.js';

describe('PfeIrisService', () => {
  const service = new PfeIrisService();

  it('présente le module', () => {
    expect(service.getStatus()).toEqual({
      module: 'pfe-iris',
      label: 'PFE IRIS',
      message: 'Bonjour depuis le module PFE IRIS !',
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
