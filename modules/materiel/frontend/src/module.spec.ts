import { describe, expect, it } from 'vitest';
import { matchModulePage } from '@estin/shell-ui';
import { formatDay, formatInstant, personLabel } from './format';
import { fill, m } from './i18n';
import { materielModule } from './index';
import { paths } from './paths';

describe('module materiel', () => {
  it('a une page pour chaque adresse utilisée par le module', () => {
    const urls = Object.values(paths).map((path) =>
      typeof path === 'function' ? path('x') : path,
    );
    for (const url of urls) {
      const segments = url.replace('/materiel', '').split('/').filter(Boolean);
      expect(matchModulePage(materielModule, segments), url).toBeDefined();
    }
    expect(urls).toHaveLength(materielModule.pages.length);
  });

  it('sert « nouveau » avant « :id »', () => {
    expect(matchModulePage(materielModule, ['equipements', 'nouveau'])?.page.title).toBe(
      m.equipment.newTitle,
    );
  });

  it('écrit les dates jj/mm/aaaa, au fuseau d’Alger', () => {
    expect(formatDay('2026-12-14')).toBe('14/12/2026');
    expect(formatInstant('2026-12-31T23:30:00.000Z')).toBe('01/01/2027 00:30');
    expect(formatDay(null)).toBe('—');
  });

  it('montre l’identifiant d’une personne que le référentiel ne résout pas', () => {
    expect(personLabel({ id: 'adm-0001', name: null })).toBe('adm-0001');
    expect(fill('{a} et {b}', { a: 1 })).toBe('1 et {b}');
  });
});
