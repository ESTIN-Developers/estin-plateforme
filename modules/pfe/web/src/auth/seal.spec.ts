import { describe, expect, it } from 'vitest';
import { deriveKey, seal, unseal } from './seal';

const key = deriveKey('un-secret-de-test-suffisamment-long-0123456789');
const now = 1_800_000_000_000;

describe('cookies chiffrés (AES-256-GCM)', () => {
  it('rend la valeur chiffrée (aller-retour), sans la laisser lisible', () => {
    const sealed = seal(
      { accessToken: 'jeton-secret' },
      {
        key,
        purpose: 'session',
        maxAgeSeconds: 60,
        now,
      },
    );
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(Buffer.from(sealed.slice(3), 'base64url').toString('latin1')).not.toContain(
      'jeton-secret',
    );
    expect(unseal(sealed, { key, purpose: 'session', now })).toEqual({
      accessToken: 'jeton-secret',
    });
  });

  it('chiffre deux fois la même valeur différemment (vecteur d’initialisation aléatoire)', () => {
    const options = { key, purpose: 'session', maxAgeSeconds: 60, now };
    expect(seal('x', options)).not.toBe(seal('x', options));
  });

  it('refuse un chiffré falsifié, quel que soit l’octet modifié', () => {
    const sealed = seal(
      { roles: ['student'] },
      { key, purpose: 'session', maxAgeSeconds: 60, now },
    );
    const packed = Buffer.from(sealed.slice(3), 'base64url');
    for (const index of [0, 12, packed.length - 17, packed.length - 1]) {
      const tampered = Buffer.from(packed);
      tampered[index] = (tampered[index] ?? 0) ^ 1;
      expect(unseal(`v1.${tampered.toString('base64url')}`, { key, purpose: 'session', now })).toBe(
        null,
      );
    }
  });

  it('refuse une autre clé, un autre usage, une valeur tronquée ou étrangère', () => {
    const sealed = seal('valeur', { key, purpose: 'session', maxAgeSeconds: 60, now });
    const otherKey = deriveKey('un-autre-secret-de-test-suffisamment-long-012345');
    expect(unseal(sealed, { key: otherKey, purpose: 'session', now })).toBe(null);
    expect(unseal(sealed, { key, purpose: 'login', now })).toBe(null);
    expect(unseal(sealed.slice(0, 20), { key, purpose: 'session', now })).toBe(null);
    expect(unseal('v1.@@@', { key, purpose: 'session', now })).toBe(null);
    expect(unseal('valeur en clair', { key, purpose: 'session', now })).toBe(null);
    expect(unseal(undefined, { key, purpose: 'session', now })).toBe(null);
  });

  it('refuse une valeur échue (échéance chiffrée avec elle)', () => {
    const sealed = seal('valeur', { key, purpose: 'session', maxAgeSeconds: 60, now });
    expect(unseal(sealed, { key, purpose: 'session', now: now + 59_000 })).toBe('valeur');
    expect(unseal(sealed, { key, purpose: 'session', now: now + 60_000 })).toBe(null);
  });
});
