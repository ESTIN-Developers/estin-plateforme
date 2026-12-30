import { inflateSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { writePdf, writeXlsx } from './export-writers.js';
import { parseExportQuery, parseExportReportType } from './exports.types.js';

/** Extrait les chaînes décompressées (latin1/WinAnsi) des flux FlateDecode d'un PDF. */
function extractInflatedPdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const chunks: string[] = [];
  let cursor = 0;
  while (true) {
    const startMarker = raw.indexOf('stream\n', cursor);
    if (startMarker === -1) break;
    const dataStart = startMarker + 'stream\n'.length;
    const endMarker = raw.indexOf('endstream', dataStart);
    if (endMarker === -1) break;
    let slice = buffer.subarray(dataStart, endMarker);
    if (slice.length > 0 && slice[slice.length - 1] === 0x0a) {
      slice = slice.subarray(0, slice.length - 1);
    }
    try {
      chunks.push(inflateSync(slice).toString('latin1'));
    } catch {
      // Flux non compressé ignoré
    }
    cursor = endMarker + 'endstream'.length;
  }
  return chunks.join('\n');
}

describe('exports validation et générateurs XLSX/PDF', () => {
  it('valide reportType, format et statut', () => {
    expect(parseExportReportType('assignments')).toBe('assignments');
    expect(
      parseExportQuery('subjects', { format: 'xlsx', status: 'validated', q: ' IA ' }),
    ).toEqual({
      format: 'xlsx',
      status: 'validated',
      q: 'IA',
    });

    try {
      parseExportReportType('inconnu');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).getStatus()).toBe(422);
    }

    try {
      parseExportQuery('subjects', { format: 'csv', status: 'bad_status' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).getStatus()).toBe(422);
    }
  });

  it('génère un fichier XLSX lisible préservant les accents français', async () => {
    const buffer = await writeXlsx({
      title: 'Évaluation des projets de fin d’études',
      subtitle: 'Critères : cybersécurité, élèves inscrits, année 2026-2027',
      sheetName: 'Affectations',
      columns: [
        { header: 'Étudiant', width: 25 },
        { header: 'Sujet proposé', width: 35 },
      ],
      rows: [['François Élève', 'Détection d’anomalies réseau et modèle général']],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('Affectations');
    expect(sheet).toBeDefined();
    expect(sheet?.getCell(1, 1).value).toBe('Évaluation des projets de fin d’études');
    expect(sheet?.getCell(4, 1).value).toBe('Étudiant');
    expect(sheet?.getCell(5, 1).value).toBe('François Élève');
    expect(sheet?.getCell(5, 2).value).toBe('Détection d’anomalies réseau et modèle général');
  });

  it('génère un fichier PDF valide encodant les accents français en WinAnsi', async () => {
    const buffer = await writePdf({
      title: 'Évaluation générale',
      subtitle: 'Filière Cybersécurité — Résultats',
      sheetName: 'Sujets',
      columns: [
        { header: 'Étudiant', width: 25 },
        { header: 'Intitulé', width: 35 },
      ],
      rows: [['François Bélaid', 'Détection réseau']],
    });

    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    const content = extractInflatedPdfText(buffer);
    // pdfkit encode les polices Helvetica en hexadécimal WinAnsi (`[...] TJ`) avec crénage.
    const decoder = new TextDecoder('windows-1252');
    const tjBlocks = content.match(/\[[^\]]*\]\s*TJ/g) ?? [];
    const lines = tjBlocks.map((block) => {
      const hexTokens = block.match(/<([0-9a-fA-F]+)>/g) ?? [];
      return hexTokens.map((t) => decoder.decode(Buffer.from(t.slice(1, -1), 'hex'))).join('');
    });
    expect(lines).toContain('Évaluation générale');
    expect(lines).toContain('Filière Cybersécurité — Résultats');
    expect(lines).toContain('Étudiant');
    expect(lines).toContain('Intitulé');
    expect(lines).toContain('François Bélaid');
    expect(lines).toContain('Détection réseau');
  });
});
