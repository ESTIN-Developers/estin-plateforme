import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';

const REQUIRED = ['nom', 'prenom'] as const;

describe('parseCsv', () => {
  it('lit un fichier nominal avec séparateur point-virgule', () => {
    const result = parseCsv('nom;prenom\nBenali;Amina\nHaddad;Nour\n', {
      requiredHeaders: REQUIRED,
    });

    expect(result.delimiter).toBe(';');
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({
      line: 2,
      values: { nom: 'Benali', prenom: 'Amina' },
    });
  });

  it('détecte le séparateur virgule', () => {
    const result = parseCsv('nom,prenom\nBenali,Amina\n', { requiredHeaders: REQUIRED });

    expect(result.delimiter).toBe(',');
    expect(result.rows[0]?.values).toEqual({ nom: 'Benali', prenom: 'Amina' });
  });

  it('gère les guillemets, le séparateur et le guillemet échappé', () => {
    const result = parseCsv('nom;prenom\n"Dupont;Durand";"Amina ""Ami"""\n', {
      requiredHeaders: REQUIRED,
    });

    expect(result.errors).toEqual([]);
    expect(result.rows[0]?.values).toEqual({
      nom: 'Dupont;Durand',
      prenom: 'Amina "Ami"',
    });
  });

  it('retire le BOM UTF-8', () => {
    const result = parseCsv('\uFEFFnom,prenom\nBenali,Amina\n', {
      requiredHeaders: REQUIRED,
    });

    expect(result.headers).toEqual(['nom', 'prenom']);
    expect(result.rows[0]?.values.nom).toBe('Benali');
  });

  it('gère les retours chariot CRLF', () => {
    const result = parseCsv('nom;prenom\r\nBenali;Amina\r\nHaddad;Nour\r\n', {
      requiredHeaders: REQUIRED,
    });

    expect(result.errors).toEqual([]);
    expect(result.rows.map((row) => row.line)).toEqual([2, 3]);
    expect(result.rows[1]?.values.prenom).toBe('Nour');
  });

  it('gère les retours à la ligne dans un champ entre guillemets', () => {
    const result = parseCsv('nom;prenom\n"Benali\nAli";Amina\nHaddad;Nour\n', {
      requiredHeaders: REQUIRED,
    });

    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]?.values.nom).toBe('Benali\nAli');
    expect(result.rows[1]?.line).toBe(4);
  });

  it('conserve les caractères accentués', () => {
    const result = parseCsv('nom;prenom\nBéjaïa;Sétif\n', { requiredHeaders: REQUIRED });

    expect(result.rows[0]?.values).toEqual({ nom: 'Béjaïa', prenom: 'Sétif' });
  });

  it('signale une ligne incomplète', () => {
    const result = parseCsv('nom;prenom\nBenali\nHaddad;Nour\n', {
      requiredHeaders: REQUIRED,
    });

    expect(result.rows).toHaveLength(1);
    expect(result.errors).toEqual([
      expect.objectContaining({ line: 2, code: 'INCOMPLETE_ROW' }),
    ]);
  });

  it('signale une ligne avec trop de colonnes', () => {
    const result = parseCsv('nom;prenom\nBenali;Amina;Alger\n', { requiredHeaders: REQUIRED });

    expect(result.rows).toEqual([]);
    expect(result.errors).toEqual([
      expect.objectContaining({ line: 2, code: 'TOO_MANY_COLUMNS' }),
    ]);
  });

  it('refuse un fichier vide', () => {
    const result = parseCsv('', { requiredHeaders: REQUIRED });

    expect(result.headers).toEqual([]);
    expect(result.rows).toEqual([]);
    expect(result.errors[0]).toMatchObject({ line: 1, code: 'FILE_EMPTY' });
  });

  it('refuse un en-tête obligatoire manquant', () => {
    const result = parseCsv('nom\nBenali\n', { requiredHeaders: REQUIRED });

    expect(result.rows).toEqual([]);
    expect(result.errors).toContainEqual(
      expect.objectContaining({ code: 'HEADER_MISSING', column: 'prenom' }),
    );
  });

  it('refuse une colonne inconnue', () => {
    const result = parseCsv('nom;prenom;age\nBenali;Amina;20\n', {
      requiredHeaders: REQUIRED,
      allowedHeaders: REQUIRED,
    });

    expect(result.rows).toEqual([]);
    expect(result.errors).toContainEqual(
      expect.objectContaining({ code: 'HEADER_NOT_ALLOWED', column: 'age' }),
    );
  });

  it('signale un guillemet non fermé', () => {
    const result = parseCsv('nom;prenom\n"Benali;Amina\n', { requiredHeaders: REQUIRED });

    expect(result.rows).toEqual([]);
    expect(result.errors).toEqual([
      expect.objectContaining({ code: 'CSV_INVALID', line: 2 }),
    ]);
  });
});
