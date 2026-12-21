import { describe, expect, it } from 'vitest';
import { readZip } from '../testing/read-zip.js';
import { assignmentsPdf, assignmentsXlsx, type ExportRow } from './assignments-export.js';

/**
 * Fichiers de l'état des affectations (ancien code:apps/api/src/modules/candidature/etat-export.ts,
 * qui s'appuyait sur exceljs et pdfkit) : écrits sans dépendance, contrôlés ici octet par octet.
 */

const ROW: ExportRow = {
  studentName: 'Karim Ouali',
  studentId: 'etu-0083',
  registrationNumber: '2022-0001',
  promotionId: 'pro-2026-3cs-ia',
  subjectRef: 'PFE-2027-001',
  subjectTitle: 'Détection de fraudes & <anomalies> « bancaires »',
  supervisorName: 'Meriem Lounis',
  supervisorId: 'ens-0010',
  assignedOn: '12 décembre 2026',
  state: 'Affecté',
};

const UNASSIGNED: ExportRow = {
  studentName: '',
  studentId: 'etu-0055',
  registrationNumber: '',
  promotionId: '',
  subjectRef: '',
  subjectTitle: 'Aucun sujet',
  supervisorName: '',
  supervisorId: '',
  assignedOn: '',
  state: 'Non affecté',
};

const TITLE = 'État des affectations · campagne 2026-2027';

describe('assignmentsXlsx', () => {
  it('écrit un classeur Excel valide : parties attendues, CRC justes, en-tête et lignes', () => {
    const file = assignmentsXlsx([ROW, UNASSIGNED], TITLE);
    expect(file.subarray(0, 2).toString()).toBe('PK');

    const parts = readZip(file);
    expect([...parts.keys()].sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    const sheet = parts.get('xl/worksheets/sheet1.xml')?.toString('utf8') ?? '';
    const cells = [...sheet.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map((m) => m[1]);
    expect(cells.slice(0, 11)).toEqual([
      'Étudiant',
      'Identifiant',
      'Matricule',
      'Promotion',
      'Cote',
      'Sujet de PFE',
      'Encadrant',
      'Encadrant (identifiant)',
      "Date d'affectation",
      'Statut',
      'Karim Ouali',
    ]);
    // Texte échappé pour le XML, accents en UTF-8.
    expect(sheet).toContain('Détection de fraudes &amp; &lt;anomalies&gt; « bancaires »');
    // Cellules vides omises : la ligne de l'étudiant non affecté garde son identifiant et son statut.
    expect(sheet).toContain(
      '<c r="B3" t="inlineStr"><is><t xml:space="preserve">etu-0055</t></is></c>',
    );
    expect(sheet).not.toContain('<c r="A3"');
    // En-tête figé, filtre automatique sur toutes les colonnes.
    expect(sheet).toContain(
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>',
    );
    expect(sheet).toContain('<autoFilter ref="A1:J3"/>');
    expect(parts.get('xl/workbook.xml')?.toString('utf8')).toContain('<sheet name="Affectations"');
    expect(parts.get('docProps/core.xml')?.toString('utf8')).toContain(
      `<dc:title>${TITLE}</dc:title>`,
    );
  });

  it('sans ligne : un classeur avec la seule ligne d’en-tête', () => {
    const sheet = readZip(assignmentsXlsx([], TITLE))
      .get('xl/worksheets/sheet1.xml')
      ?.toString('utf8');
    expect(sheet).toContain('<autoFilter ref="A1:J1"/>');
    expect(sheet).not.toContain('<row r="2"');
  });
});

describe('assignmentsPdf', () => {
  /** Objets du PDF et table des renvois : chaque entrée pointe bien sur « n 0 obj ». */
  function checkStructure(pdf: Buffer): { text: string; pages: number } {
    const text = pdf.toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const [, first, count] = /xref\n(\d+) (\d+)\n/.exec(text.slice(startxref)) ?? [];
    expect(first).toBe('0');
    const offsets = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
      Number(m[1]),
    );
    expect(offsets).toHaveLength(Number(count) - 1);
    offsets.forEach((offset, index) => {
      expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
    });
    const pages = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(text)?.[1]);
    return { text, pages };
  }

  it('écrit un PDF valide : titre, sous-titre, en-tête, lignes, total ; texte en WinAnsi échappé', () => {
    const pdf = assignmentsPdf(
      [ROW, UNASSIGNED],
      TITLE,
      'Édité le 17 décembre 2026 · tous les étudiants',
    );
    const { text, pages } = checkStructure(pdf);
    expect(pages).toBe(1);
    expect(text).toContain('/BaseFont /Helvetica /Encoding /WinAnsiEncoding');
    expect(text).toContain('/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding');
    expect(text).toContain('/MediaBox [0 0 842 595]');
    // « · » et « É » en WinAnsi (0xB7, 0xC9), parenthèses échappées.
    expect(
      pdf.includes(Buffer.from('(\xC9tat des affectations \xB7 campagne 2026-2027) Tj', 'latin1')),
    ).toBe(true);
    expect(text).toContain('(Karim Ouali) Tj');
    expect(text).toContain('(etu-0083 \xB7 2022-0001) Tj');
    expect(text).toContain('(2 \xE9tudiants) Tj');
    expect(
      assignmentsPdf(
        [{ ...UNASSIGNED, subjectTitle: 'Sujet (pilote) \\ test' }],
        TITLE,
        '',
      ).toString('latin1'),
    ).toContain('(Sujet \\(pilote\\) \\\\ test) Tj');
  });

  it('remplace par « ? » les caractères hors WinAnsi et passe à la page suivante quand elle est pleine', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({
      ...ROW,
      studentId: `etu-${String(i).padStart(4, '0')}`,
      subjectTitle: `${ROW.subjectTitle} — ${'très long titre de sujet '.repeat(4)} 漢字`,
    }));
    const { text, pages } = checkStructure(assignmentsPdf(rows, TITLE, 'Sous-titre'));
    expect(pages).toBeGreaterThan(1);
    expect(text).toContain('??');
    expect(text).toContain('\x97'); // tiret cadratin en WinAnsi
    expect(text).toContain('(60 \xE9tudiants) Tj');
    // L'en-tête du tableau est répété sur chaque page.
    expect(text.match(/\(Sujet de PFE\) Tj/g)).toHaveLength(pages);
  });

  it('ne laisse jamais le total seul sur une page, sous un en-tête sans ligne', () => {
    // Selon le nombre de lignes, la page se remplit pile avant le total : le cas de la recette (15).
    for (let count = 1; count <= 45; count += 1) {
      const rows = Array.from({ length: count }, (_, i) => ({
        ...ROW,
        studentId: `etu-${String(i).padStart(4, '0')}`,
      }));
      const { text } = checkStructure(assignmentsPdf(rows, TITLE, 'Sous-titre'));
      const streams = [...text.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1] ?? '');
      const total = `(${count} ${count > 1 ? '\xE9tudiants' : '\xE9tudiant'}) Tj`;
      const last = streams.find((stream) => stream.includes(total));
      expect(last, `${count} lignes`).toBeDefined();
      expect(last, `${count} lignes`).toContain('(Karim Ouali) Tj');
    }
  });
});
