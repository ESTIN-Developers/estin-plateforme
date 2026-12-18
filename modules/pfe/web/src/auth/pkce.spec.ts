import { describe, expect, it } from 'vitest';
import { codeChallengeS256, createCodeVerifier, randomToken, sameSecret } from './pkce';

describe('PKCE', () => {
  it('calcule le défi S256 de l’exemple de la RFC 7636 (annexe B)', () => {
    expect(codeChallengeS256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('tire des vérificateurs conformes (43 caractères non réservés), tous différents', () => {
    const verifiers = Array.from({ length: 20 }, createCodeVerifier);
    for (const verifier of verifiers) expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set(verifiers).size).toBe(verifiers.length);
    expect(randomToken()).not.toBe(randomToken());
  });

  it('compare deux secrets à temps constant', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abd')).toBe(false);
    expect(sameSecret('abc', 'abcd')).toBe(false);
  });
});
