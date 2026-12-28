import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('fichier CSV', () => {
  it('commence par un BOM, sépare par « ; » et termine chaque ligne par CRLF', () => {
    expect(
      toCsv([
        ['a', 'b'],
        ['c', ''],
      ]),
    ).toBe('\uFEFF"a";"b"\r\n"c";""\r\n');
  });

  it('double les guillemets et garde les séparateurs dans le champ', () => {
    expect(toCsv([['un « a » ; "b"\nc']])).toBe('\uFEFF"un « a » ; ""b""\nc"\r\n');
  });

  it.each(['=1+1', '+33', '-2', '@cmd', '\tx', '\rx'])('neutralise la formule « %j »', (value) => {
    expect(toCsv([[value]])).toBe(`\uFEFF"'${value}"\r\n`);
  });
});
