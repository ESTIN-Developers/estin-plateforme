import { describe, expect, it } from 'vitest';
import { TEST_CONFIG } from '../testing/tokens';
import { isSecureRequest, webOriginCheck } from './config';

const production = (origin?: string) => ({
  NODE_ENV: 'production',
  ...(origin === undefined ? {} : { PFE_WEB_ORIGIN: origin }),
});

describe('PFE_WEB_ORIGIN en production', () => {
  it('obligatoire', () => {
    expect(webOriginCheck(production())).toMatchObject({ level: 'error' });
    expect(webOriginCheck(production(''))).toMatchObject({ level: 'error' });
  });

  it('en https://, une origine seule', () => {
    expect(webOriginCheck(production('https://pfe.estin.dz'))).toBe(null);
    expect(webOriginCheck(production('https://pfe.estin.dz/'))).toBe(null);
    expect(webOriginCheck(production('https://pfe.estin.dz:8443'))).toBe(null);
    expect(webOriginCheck(production('https://pfe.estin.dz/pfe'))).toMatchObject({
      level: 'error',
    });
    expect(webOriginCheck(production('pas une adresse'))).toMatchObject({ level: 'error' });
  });

  it('refuse http:// hors de la machine elle-même', () => {
    const check = webOriginCheck(production('http://pfe.estin.dz'));
    expect(check).toMatchObject({ level: 'error' });
    expect(check?.message).toContain('https://');
    expect(webOriginCheck(production('http://10.0.0.5:3000'))).toMatchObject({ level: 'error' });
    expect(webOriginCheck(production('http://localhost.evil.example:3000'))).toMatchObject({
      level: 'error',
    });
  });

  it('accepte http://localhost:<port> et http://127.0.0.1:<port> (tunnel SSH) avec un avertissement', () => {
    expect(webOriginCheck(production('http://localhost:3000'))).toMatchObject({
      level: 'warning',
    });
    expect(webOriginCheck(production('http://127.0.0.1:3000'))).toMatchObject({
      level: 'warning',
    });
  });

  it('rien à vérifier hors production', () => {
    expect(webOriginCheck({ NODE_ENV: 'development' })).toBe(null);
    expect(webOriginCheck({})).toBe(null);
  });
});

describe('schéma vu par un composant serveur', () => {
  const headers = (proto?: string) => new Headers(proto ? { 'x-forwarded-proto': proto } : {});

  it('PFE_WEB_ORIGIN d’abord, sinon x-forwarded-proto (comme request.nextUrl)', () => {
    expect(
      isSecureRequest(headers('http'), { ...TEST_CONFIG, origin: 'https://pfe.example' }),
    ).toBe(true);
    expect(
      isSecureRequest(headers('https'), { ...TEST_CONFIG, origin: 'http://localhost:3000' }),
    ).toBe(false);
    expect(isSecureRequest(headers('https'), TEST_CONFIG)).toBe(true);
    expect(isSecureRequest(headers('http'), TEST_CONFIG)).toBe(false);
    expect(isSecureRequest(headers(), TEST_CONFIG)).toBe(false);
  });
});
