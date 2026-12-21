import { describe, expect, it } from 'vitest';
import { parseStudentsCsv } from './csv.js';

describe('parseStudentsCsv', () => {
  it('parse un CSV valide avec point-virgule', () => {
    const csv = [
      'registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status',
      '2024-9001;Ait Ali;Nora;F;2005-01-10;Bejaia;nora.ait-ali@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    ].join('\n');
    const result = parseStudentsCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.line).toBe(2);
    expect(result.rows[0]?.values.registrationNumber).toBe('2024-9001');
    expect(result.rows[0]?.values.lastName).toBe('Ait Ali');
  });

  it('gère BOM UTF-8, guillemets, retours CRLF et virgule', () => {
    const csv =
      '\uFEFFregistrationNumber,lastName,firstName,sex,birthDate,birthPlace,institutionalEmail,entryYear,academicYearId,cohortId,groupId,status\r\n' +
      '2024-9002,"Brahimi, Jr",Yacine,M,2004-03-22,"Alger, centre",yacine.brahimi@etu.estin.test,2024,au-2026-2027,pro-2026-1cs-ia,grp-2026-1cs-ia-g1,enrolled\r\n';
    const result = parseStudentsCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.delimiter).toBe(',');
    expect(result.rows[0]?.values.lastName).toBe('Brahimi, Jr');
    expect(result.rows[0]?.values.birthPlace).toBe('Alger, centre');
  });

  it('gère les guillemets échappés', () => {
    const csv = [
      'registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status',
      '2024-9003;Ben ""Ali"";Lina;F;2005-06-05;Tizi Ouzou;lina.benali@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    ].join('\n');
    const result = parseStudentsCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows[0]?.values.lastName).toBe('Ben "Ali"');
  });

  it('refuse un fichier vide', () => {
    const result = parseStudentsCsv(' \n');
    expect(result.rows).toEqual([]);
    expect(result.errors[0]).toMatchObject({ line: 1, code: 'REQUIRED' });
  });

  it('refuse des en-têtes manquantes', () => {
    const csv = 'registrationNumber;lastName;firstName\n2024-9001;Ait Ali;Nora';
    const result = parseStudentsCsv(csv);
    expect(result.rows).toEqual([]);
    expect(result.errors.some((e) => e.code === 'REQUIRED' && e.message.includes('sex'))).toBe(
      true,
    );
  });

  it('signale une colonne en trop sur une ligne', () => {
    const csv = [
      'registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status',
      '2024-9004;Dahmani;Amine;M;2004-12-30;Setif;amine.dahmani@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled;EXTRA',
    ].join('\n');
    const result = parseStudentsCsv(csv);
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0]).toMatchObject({ line: 2, code: 'FORMAT' });
  });

  it('conserve les caractères accentués', () => {
    const csv = [
      'registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status',
      '2024-9005;Béjaïa;Zoé;F;2005-02-14;Tizi-Ouzou;zoe.bejaia@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    ].join('\n');
    const result = parseStudentsCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows[0]?.values.lastName).toBe('Béjaïa');
    expect(result.rows[0]?.values.firstName).toBe('Zoé');
  });
});
