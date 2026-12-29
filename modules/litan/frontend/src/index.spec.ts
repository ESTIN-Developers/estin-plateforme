import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { litanModule } from './index';
import { LITAN_PAGES } from './pages';

describe('Manifeste @estin/litan-frontend', () => {
  it('déclare l’identifiant et le libellé attendus', () => {
    expect(litanModule.id).toBe('litan');
    expect(litanModule.label).toBe('Matériel LITAN');
  });

  it('correspond exactement à contracts/pages.json', () => {
    const raw = readFileSync(resolve(import.meta.dirname, '../../contracts/pages.json'), 'utf8');
    const contractPages = JSON.parse(raw) as Array<{
      path: string;
      title: string;
      roles: string[];
    }>;

    expect(LITAN_PAGES.map((p) => ({ path: p.path, title: p.title, roles: [...p.roles] }))).toEqual(
      contractPages,
    );
    expect(litanModule.pages.length).toBe(contractPages.length);
  });
});
