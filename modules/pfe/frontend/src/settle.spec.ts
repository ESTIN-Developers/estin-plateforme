import { describe, expect, it } from 'vitest';
import { optional, settle } from './settle';

describe('appels facultatifs d’une page', () => {
  it('settle donne la valeur ou l’erreur, sans rejeter', async () => {
    await expect(settle(Promise.resolve(3))).resolves.toEqual({ ok: true, value: 3 });
    const error = new Error('indisponible');
    await expect(settle(Promise.reject(error))).resolves.toEqual({ ok: false, error });
  });

  it('optional donne null quand l’appel échoue', async () => {
    await expect(optional(Promise.resolve('x'))).resolves.toBe('x');
    await expect(optional(Promise.reject(new Error('404')))).resolves.toBeNull();
  });
});
