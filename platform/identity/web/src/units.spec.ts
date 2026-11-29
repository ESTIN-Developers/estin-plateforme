import { describe, expect, it } from 'vitest';
import { resolveIdentityWebConfig } from './config';
import {
  MAX_COOKIE_CHUNKS,
  parseCookies,
  readChunkedCookie,
  serializeChunkedCookie,
} from './cookies';
import { loginErrorMessage } from './login-errors';
import { isPublicPath, DEFAULT_PUBLIC_PATHS } from './next';
import { safeReturnTo } from './return-to';
import { Sealer } from './sealed';

describe('resolveIdentityWebConfig', () => {
  it('exige un secret de session d’au moins 32 caractères', () => {
    expect(() => resolveIdentityWebConfig({}, {})).toThrow(/IDENTITY_SESSION_SECRET/);
    expect(() => resolveIdentityWebConfig({}, { IDENTITY_SESSION_SECRET: 'court' })).toThrow();
  });

  it('a des valeurs par défaut de développement', () => {
    const config = resolveIdentityWebConfig({}, { IDENTITY_SESSION_SECRET: 'x'.repeat(32) });
    expect(config).toMatchObject({
      issuer: 'http://localhost:8080/realms/estin',
      clientId: 'estin-shell',
      baseUrl: 'http://localhost:3000',
      audience: 'estin-api',
    });
  });

  it('exige l’émetteur et l’adresse publique en production', () => {
    const env = { NODE_ENV: 'production', IDENTITY_SESSION_SECRET: 'x'.repeat(32) };
    expect(() => resolveIdentityWebConfig({}, env)).toThrow(/IDENTITY_ISSUER_URL/);
    expect(() =>
      resolveIdentityWebConfig(
        {},
        { ...env, IDENTITY_ISSUER_URL: 'https://id.estin.dz/realms/estin' },
      ),
    ).toThrow(/IDENTITY_WEB_BASE_URL/);
  });
});

describe('safeReturnTo', () => {
  it.each([
    ['/espace', '/espace'],
    ['/stages/offres?page=2#haut', '/stages/offres?page=2#haut'],
    ['//evil.example', '/defaut'],
    ['/\\evil.example', '/defaut'],
    ['https://evil.example', '/defaut'],
    ['javascript:alert(1)', '/defaut'],
    ['/a\nb', '/defaut'],
    [undefined, '/defaut'],
  ])('%s → %s', (input, expected) => {
    expect(safeReturnTo(input, '/defaut')).toBe(expected);
  });
});

describe('cookies découpés', () => {
  it('découpe et recolle une valeur volumineuse', () => {
    const value = 'v'.repeat(9_000);
    const headers = serializeChunkedCookie('s', value, { secure: true });
    expect(headers).toHaveLength(MAX_COOKIE_CHUNKS);
    expect(headers[0]).toMatch(/HttpOnly; SameSite=Lax; Secure$/);
    const cookie = headers
      .filter((h) => !h.includes('Max-Age=0'))
      .map((h) => h.split(';')[0])
      .join('; ');
    expect(readChunkedCookie(parseCookies(cookie), 's')).toBe(value);
  });
});

describe('Sealer', () => {
  it('chiffre, déchiffre et refuse une autre clé ou un contenu expiré', async () => {
    const sealer = new Sealer('a'.repeat(32));
    const sealed = await sealer.seal({ x: 1 }, 60);
    expect(await sealer.unseal(sealed)).toMatchObject({ x: 1 });
    expect(await new Sealer('b'.repeat(32)).unseal(sealed)).toBeUndefined();
    expect(await sealer.unseal(await sealer.seal({ x: 1 }, -10))).toBeUndefined();
  });
});

describe('messages et chemins publics', () => {
  it('traduit les codes d’erreur connus seulement', () => {
    expect(loginErrorMessage('domain')).toBe('Seules les adresses @estin.dz sont acceptées.');
    expect(loginErrorMessage('<script>')).toBeUndefined();
    expect(loginErrorMessage('toString')).toBeUndefined();
  });

  it('ferme par défaut tout ce qui n’est pas explicitement public', () => {
    expect(isPublicPath('/', DEFAULT_PUBLIC_PATHS)).toBe(true);
    expect(isPublicPath('/connexion', DEFAULT_PUBLIC_PATHS)).toBe(true);
    expect(isPublicPath('/connexion/retour', DEFAULT_PUBLIC_PATHS)).toBe(true);
    expect(isPublicPath('/connexionX', DEFAULT_PUBLIC_PATHS)).toBe(false);
    expect(isPublicPath('/espace', DEFAULT_PUBLIC_PATHS)).toBe(false);
    expect(isPublicPath('/hello', DEFAULT_PUBLIC_PATHS)).toBe(false);
  });
});
