import { describe, expect, it } from 'vitest';
import { readZip } from '../testing/read-zip.js';
import { xlsxWorkbook } from './xlsx.js';

/**
 * Classeur Excel minimal écrit sans dépendance (repris de l'export de l'état des affectations, tâche 8) :
 * textes et nombres, en-tête en gras, filtre facultatif.
 */
describe('xlsxWorkbook', () => {
  const sheetOf = (file: Buffer) =>
    readZip(file).get('xl/worksheets/sheet1.xml')?.toString('utf8') ?? '';

  it('nombres en cellules numériques, textes en ligne, cellules vides omises', () => {
    const file = xlsxWorkbook(
      {
        name: 'Indicateurs',
        columns: [
          { header: 'Indicateur', width: 46 },
          { header: 'Valeur', width: 12 },
        ],
        rows: [
          ['Sujets & projets', 12],
          ['', 2.5],
          ['Sans valeur', ''],
        ],
      },
      'Indicateurs · campagne 2026-2027',
    );
    expect(file.subarray(0, 2).toString()).toBe('PK');
    const sheet = sheetOf(file);
    expect(sheet).toContain(
      '<row r="2"><c r="A2" t="inlineStr"><is><t xml:space="preserve">Sujets &amp; projets</t></is></c><c r="B2"><v>12</v></c></row>',
    );
    expect(sheet).toContain('<row r="3"><c r="B3"><v>2.5</v></c></row>');
    expect(sheet).toContain(
      '<row r="4"><c r="A4" t="inlineStr"><is><t xml:space="preserve">Sans valeur</t></is></c></row>',
    );
    expect(sheet).toContain('<col min="1" max="1" width="46" customWidth="1"/>');
    // Sans filtre : ni volet figé ni filtre automatique.
    expect(sheet).not.toContain('<pane');
    expect(sheet).not.toContain('<autoFilter');
    const parts = readZip(file);
    expect(parts.get('xl/workbook.xml')?.toString('utf8')).toContain('<sheet name="Indicateurs"');
    expect(parts.get('xl/workbook.xml')?.toString('utf8')).not.toContain('definedName');
    expect(parts.get('docProps/core.xml')?.toString('utf8')).toContain(
      '<dc:title>Indicateurs · campagne 2026-2027</dc:title>',
    );
  });

  it('avec filtre : en-tête figé et filtre automatique sur toutes les colonnes', () => {
    const sheet = sheetOf(
      xlsxWorkbook(
        {
          name: 'Liste',
          columns: [
            { header: 'A', width: 10 },
            { header: 'B', width: 10 },
            { header: 'C', width: 10 },
          ],
          rows: [['x', 'y', 'z']],
          filter: true,
        },
        'Liste',
      ),
    );
    expect(sheet).toContain(
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>',
    );
    expect(sheet).toContain('<autoFilter ref="A1:C2"/>');
  });
});
