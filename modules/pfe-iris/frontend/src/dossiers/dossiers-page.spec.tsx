import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AuthorizationsView } from './authorizations-page';
import { DossierDetailView } from './dossier-detail-page';
import { DossiersListView } from './dossiers-page';
import { canUserUploadType, formatFileSize, missingDocumentTypes } from './labels';
import type { DocumentVersion, Dossier } from './types';

const SAMPLE_VERSION: DocumentVersion = {
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  documentId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  type: 'thesis',
  version: 1,
  fileName: 'memoire-final.pdf',
  sizeBytes: 2048,
  sha256: 'abc123',
  uploadedBy: 'etu-0083',
  createdAt: '2026-12-26T10:00:00.000Z',
};

const INCOMPLETE_DOSSIER: Dossier = {
  assignmentId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  studentId: 'etu-0083',
  subjectId: '11111111-1111-4111-8111-111111111111',
  supervisorId: 'ens-0009',
  complete: false,
  defenseId: null,
  documents: [
    { type: 'authorization', present: false, latestVersion: null },
    { type: 'thesis', present: true, latestVersion: SAMPLE_VERSION },
    { type: 'plagiarism_report', present: false, latestVersion: null },
  ],
};

describe('dossiers et documents PDF (US-25..30)', () => {
  it('calcule les pièces manquantes, la taille lisible et les droits de dépôt', () => {
    expect(missingDocumentTypes(INCOMPLETE_DOSSIER)).toEqual([
      'authorization',
      'plagiarism_report',
    ]);
    expect(formatFileSize(512)).toBe('512 o');
    expect(formatFileSize(2048)).toBe('2 Ko');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2 Mo');

    expect(canUserUploadType(INCOMPLETE_DOSSIER, 'ens-0009', 'authorization')).toBe(true);
    expect(canUserUploadType(INCOMPLETE_DOSSIER, 'etu-0083', 'authorization')).toBe(false);
    expect(canUserUploadType(INCOMPLETE_DOSSIER, 'etu-0083', 'thesis')).toBe(true);
    expect(
      canUserUploadType({ ...INCOMPLETE_DOSSIER, defenseId: 'def-1' }, 'etu-0083', 'thesis'),
    ).toBe(false);
  });

  it('affiche la liste des dossiers avec complétude et pièces manquantes', () => {
    const html = renderToStaticMarkup(
      <DossiersListView dossiers={[INCOMPLETE_DOSSIER]} emptyFiltered={false} onReset={vi.fn()} />,
    );
    expect(html).toContain('etu-0083');
    expect(html).toContain('ens-0009');
    expect(html).toContain('Incomplet');
    expect(html).toContain('Autorisation de soutenance');
    expect(html).toContain('Rapport de plagiat');
    expect(html).toContain('Ouvrir le dossier');
  });

  it('affiche le détail avec dépôt ciblé par rôle, verrou soutenance et historique admin', () => {
    const studentHtml = renderToStaticMarkup(
      <DossierDetailView
        dossier={INCOMPLETE_DOSSIER}
        currentUserId="etu-0083"
        history={null}
        onUpload={vi.fn()}
      />,
    );
    expect(studentHtml).toContain('memoire-final.pdf');
    expect(studentHtml).toContain('Télécharger le PDF');
    expect(studentHtml).toContain('Dossier incomplet');
    expect(studentHtml).not.toContain('Historique des dépôts');

    const adminHtml = renderToStaticMarkup(
      <DossierDetailView
        dossier={{ ...INCOMPLETE_DOSSIER, defenseId: 'def-1' }}
        currentUserId="adm-0001"
        history={[SAMPLE_VERSION]}
      />,
    );
    expect(adminHtml).toContain('Remplacement verrouillé');
    expect(adminHtml).toContain('Historique des dépôts et remplacements');
    expect(adminHtml).toContain('v1');
  });

  it('affiche l’écran des autorisations enseignant', () => {
    const html = renderToStaticMarkup(
      <AuthorizationsView dossiers={[INCOMPLETE_DOSSIER]} onUpload={vi.fn()} />,
    );
    expect(html).toContain('Étudiant : etu-0083');
    expect(html).toContain('À déposer');
    expect(html).toContain('Déposer l’autorisation');
  });
});
