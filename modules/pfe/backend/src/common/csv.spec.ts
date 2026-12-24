import { describe, expect, it } from 'vitest';
import { toCsv } from './csv.js';

describe('toCsv (export CSV pour Excel)', () => {
  it('UTF-8 avec BOM, séparateur « ; », lignes CRLF, chaque cellule entre guillemets', () => {
    expect(
      toCsv(
        ['Date', 'Opération'],
        [
          ['2026-12-17', 'Sujet validé'],
          ['2026-12-18', 'Réglages'],
        ],
      ),
    ).toBe('\uFEFF"Date";"Opération"\r\n"2026-12-17";"Sujet validé"\r\n"2026-12-18";"Réglages"');
  });

  it('double les guillemets ; garde « ; » et les retours à la ligne dans la cellule', () => {
    expect(toCsv(['A'], [['Il a dit "non" ; puis\nest parti']])).toBe(
      '\uFEFF"A"\r\n"Il a dit ""non"" ; puis\nest parti"',
    );
  });

  it('neutralise une cellule qui commencerait une formule (=, +, -, @, tabulation, retour)', () => {
    expect(
      toCsv(['A'], [['=HYPERLINK("x")'], ['+1'], ['-2'], ['@SUM(A1)'], ['\tx'], ['\rx'], ['a=b']]),
    ).toBe(
      '\uFEFF"A"\r\n"\'=HYPERLINK(""x"")"\r\n"\'+1"\r\n"\'-2"\r\n"\'@SUM(A1)"\r\n"\'\tx"\r\n"\'\rx"\r\n"a=b"',
    );
  });

  it('sans ligne : seulement l’en-tête', () => {
    expect(toCsv(['A', 'B'], [])).toBe('\uFEFF"A";"B"');
  });
});
