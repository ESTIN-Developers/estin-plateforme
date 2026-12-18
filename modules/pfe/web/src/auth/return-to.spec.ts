import { describe, expect, it } from 'vitest';
import { safeReturnTo } from './return-to';

describe('page de retour après la connexion (returnTo)', () => {
  it('accepte les pages /pfe de l’application, requête comprise', () => {
    expect(safeReturnTo('/pfe')).toBe('/pfe');
    expect(safeReturnTo('/pfe/etudiant/sujets')).toBe('/pfe/etudiant/sujets');
    expect(safeReturnTo('/pfe/enseignant/candidatures?sujet=PFE-2027-014')).toBe(
      '/pfe/enseignant/candidatures?sujet=PFE-2027-014',
    );
    expect(safeReturnTo('/pfe?x=1')).toBe('/pfe?x=1');
  });

  it.each([
    ['//evil.example/pfe'],
    ['//evil.example'],
    ['https://evil.example/pfe'],
    ['http:/pfe'],
    ['javascript:alert(1)'],
    ['/\\evil.example'],
    ['/pfe\\..\\..\\evil'],
    ['/connexion'],
    ['/api/v1/pfe/dashboard'],
    ['/pfex'],
    ['/pfe-admin'],
    ['/pfe/../admin'],
    ['/pfe/%0d%0aSet-Cookie:x'.replace('%0d%0a', '\r\n')],
    ['pfe/etudiant'],
    [''],
  ])('refuse %j', (value) => {
    expect(safeReturnTo(value)).toBe(null);
  });

  it('refuse ce qui n’est pas une chaîne, ou une adresse démesurée', () => {
    expect(safeReturnTo(undefined)).toBe(null);
    expect(safeReturnTo(null)).toBe(null);
    expect(safeReturnTo(['/pfe'])).toBe(null);
    expect(safeReturnTo(`/pfe/${'a'.repeat(3000)}`)).toBe(null);
  });
});
