import { describe, expect, it } from 'vitest';
import { checkEstinEmail, isEstinEmail } from './email-domain.js';

describe('checkEstinEmail', () => {
  it('accepte une adresse @estin.dz et la normalise', () => {
    expect(checkEstinEmail('  Karim.Ouali@ESTIN.dz ')).toEqual({
      ok: true,
      email: 'karim.ouali@estin.dz',
    });
  });

  it.each([
    ['karim@gmail.com'],
    ['karim@estin.test'],
    ['karim@etu.estin.dz'],
    ['karim@estin.dz.evil.com'],
    ['karim@notestin.dz'],
  ])('refuse le domaine de %s', (email) => {
    expect(checkEstinEmail(email)).toEqual({ ok: false, reason: 'domain' });
  });

  it.each([[''], ['   '], [undefined], [42]])('refuse une saisie vide (%s)', (value) => {
    expect(checkEstinEmail(value)).toEqual({ ok: false, reason: 'empty' });
  });

  it.each([
    ['etu-0083'],
    ['@estin.dz'],
    ['a b@estin.dz'],
    ['karim@'],
    [`${'a'.repeat(250)}@estin.dz`],
  ])('refuse une adresse mal formée (%s)', (email) => {
    expect(checkEstinEmail(email)).toMatchObject({ ok: false });
    expect(isEstinEmail(email)).toBe(false);
  });
});
