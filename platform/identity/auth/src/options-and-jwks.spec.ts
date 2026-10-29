import { describe, expect, it, vi } from 'vitest';
import { RemoteJwks, resolveIdentityAuthOptions, KeyResolutionError } from './index.js';
import { createTestTokenIssuer } from './testing/index.js';

describe('resolveIdentityAuthOptions', () => {
  it('a des valeurs par défaut de développement', () => {
    expect(resolveIdentityAuthOptions({}, {})).toEqual({
      issuer: 'http://localhost:8080/realms/estin',
      audience: 'estin-api',
      jwksUrl: 'http://localhost:8080/realms/estin/protocol/openid-connect/certs',
      clockToleranceSeconds: 30,
    });
  });

  it('lit les variables IDENTITY_*', () => {
    const options = resolveIdentityAuthOptions(
      {},
      {
        IDENTITY_ISSUER_URL: 'https://staging.estin.test/realms/estin/',
        IDENTITY_AUDIENCE: 'autre',
        IDENTITY_CLOCK_TOLERANCE_SECONDS: '5',
      },
    );
    expect(options.jwksUrl).toBe(
      'https://staging.estin.test/realms/estin/protocol/openid-connect/certs',
    );
    expect(options.audience).toBe('autre');
    expect(options.clockToleranceSeconds).toBe(5);
  });

  it('exige IDENTITY_ISSUER_URL en production', () => {
    expect(() => resolveIdentityAuthOptions({}, { NODE_ENV: 'production' })).toThrow(
      /IDENTITY_ISSUER_URL/,
    );
  });

  it('refuse une tolérance d’horloge invalide', () => {
    expect(() =>
      resolveIdentityAuthOptions({}, { IDENTITY_CLOCK_TOLERANCE_SECONDS: 'beaucoup' }),
    ).toThrow();
  });
});

describe('RemoteJwks', () => {
  const tokens = createTestTokenIssuer();
  const kid = tokens.jwks.keys[0]?.kid ?? '';
  const okResponse = () =>
    Promise.resolve(new Response(JSON.stringify(tokens.jwks), { status: 200 }));

  it('charge les clés une fois et les garde en cache', async () => {
    const fetchMock = vi.fn(okResponse);
    const jwks = new RemoteJwks('http://kc.test/certs', { fetch: fetchMock });
    expect(await jwks.getKey(kid)).toBeDefined();
    expect(await jwks.getKey(kid)).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ne recharge pas plus d’une fois par intervalle pour un kid inconnu', async () => {
    const fetchMock = vi.fn(okResponse);
    const jwks = new RemoteJwks('http://kc.test/certs', { fetch: fetchMock });
    expect(await jwks.getKey('inconnu')).toBeUndefined();
    expect(await jwks.getKey('inconnu')).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ignore les clés de chiffrement', async () => {
    const encOnly = { keys: tokens.jwks.keys.map((k) => ({ ...k, use: 'enc' })) };
    const jwks = new RemoteJwks('http://kc.test/certs', {
      fetch: () => Promise.resolve(new Response(JSON.stringify(encOnly))),
    });
    expect(await jwks.getKey(kid)).toBeUndefined();
  });

  it('lève KeyResolutionError si Keycloak ne répond pas', async () => {
    const jwks = new RemoteJwks('http://kc.test/certs', {
      fetch: () => Promise.resolve(new Response('', { status: 502 })),
    });
    await expect(jwks.getKey(kid)).rejects.toBeInstanceOf(KeyResolutionError);
  });
});
