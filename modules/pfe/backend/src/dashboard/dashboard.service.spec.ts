import { describe, expect, it } from 'vitest';
import type { Actor } from '../common/current-actor.js';
import { readZip } from '../testing/read-zip.js';
import { dashboardKind, indicatorsXlsx } from './dashboard.service.js';

/** Règles pures des tableaux de bord (sans base) ; le comportement complet est dans dashboard.service.db.spec.ts. */

const actor = (...roles: Actor['roles']): Actor => ({
  personId: 'ens-0010',
  roles,
  departmentId: 'dep-ia',
});

describe('dashboardKind (R16 : le rôle le plus élevé l’emporte)', () => {
  it.each([
    [['student'], 'student'],
    [['teacher'], 'teacher'],
    [['teacher', 'department-head'], 'teacher'],
    [['department-head'], 'teacher'],
    [['administration'], 'administration'],
    [['teacher', 'administration'], 'administration'],
    [['student', 'teacher'], 'teacher'],
    [['student', 'department-head', 'administration'], 'administration'],
  ] as const)('%j → %s', (roles, kind) => {
    expect(dashboardKind(actor(...roles))).toBe(kind);
  });
});

describe('indicatorsXlsx (ancien exportIndicateurs)', () => {
  const cells = (file: Buffer) => {
    const sheet = readZip(file).get('xl/worksheets/sheet1.xml')?.toString('utf8') ?? '';
    return sheet;
  };

  it("une feuille « Indicateurs » : en-tête « Campagne <année> » / « Valeur », une ligne par indicateur, dans l'ordre de l'ancien export", () => {
    const sheet = cells(
      indicatorsXlsx({ students: 120, subjectsProposed: 40, archivedProjects: 0 }, '2026-2027'),
    );
    expect(sheet).toContain(
      '<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Campagne 2026-2027</t></is></c>',
    );
    expect(sheet).toContain(
      '<c r="B1" s="1" t="inlineStr"><is><t xml:space="preserve">Valeur</t></is></c>',
    );
    expect(sheet).toContain(
      '<c r="A2" t="inlineStr"><is><t xml:space="preserve">Étudiants concernés par le PFE</t></is></c><c r="B2"><v>120</v></c>',
    );
    expect(sheet).toContain('<c r="B4"><v>40</v></c>');
    expect(sheet).toContain(
      '<c r="A20" t="inlineStr"><is><t xml:space="preserve">Dossiers archivés</t></is></c><c r="B20"><v>0</v></c>',
    );
    expect(sheet).not.toContain('<row r="21"');
  });

  it('indicateur absent (référentiel injoignable) : « Référentiel injoignable », jamais un nombre inventé', () => {
    const sheet = cells(indicatorsXlsx({ subjectsProposed: 3 }, '2026-2027'));
    expect(sheet).toContain(
      '<c r="B3" t="inlineStr"><is><t xml:space="preserve">Référentiel injoignable</t></is></c>',
    );
    expect(sheet).toContain('<c r="B4"><v>3</v></c>');
  });
});
