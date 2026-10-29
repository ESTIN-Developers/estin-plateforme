import { describe, expect, it } from 'vitest';
import { MODULES, findModule, navigation } from './modules';

describe('registre des modules de la coque', () => {
  it('branche le module Hello', () => {
    expect(findModule('hello')?.label).toBe('Hello module');
  });

  it('a des identifiants uniques', () => {
    const ids = MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('construit le menu : accueil puis modules par ordre alphabétique', () => {
    const items = navigation([
      { id: 'stages', label: 'Stages', pages: [] },
      { id: 'emploi-du-temps', label: 'Emploi du temps', pages: [] },
    ]);
    expect(items.map((i) => i.href)).toEqual(['/', '/emploi-du-temps', '/stages']);
  });
});
