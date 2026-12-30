import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN,
  COLLEAGUE,
  STUDENT,
  TEACHER,
  createTestApp,
  type TestApp,
  type TestPerson,
} from '../testing/test-app.js';

const OTHER_STUDENT: TestPerson = { id: 'etu-0084', roles: ['student'] };
const VALID_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'ascii');
const FAKE_PDF = Buffer.from('not a pdf content', 'ascii');

describe('Dossiers API — Phase 4, Lot 1 (US-25..29)', () => {
  let test: TestApp;
  let tempDir: string;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'pfe-iris-dossiers-'));
    process.env['PFE_IRIS_STORAGE_DIR'] = tempDir;
    test = await createTestApp();
  });

  beforeEach(async () => {
    test.reference.reset();
    await test.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        pfe_iris.jury_members,
        pfe_iris.defenses,
        pfe_iris.document_versions,
        pfe_iris.documents,
        pfe_iris.assignments,
        pfe_iris.applications,
        pfe_iris.subject_events,
        pfe_iris.subjects,
        pfe_iris.audit_events
      CASCADE
    `);
  });

  afterAll(async () => {
    await test.app.close();
    delete process.env['PFE_IRIS_STORAGE_DIR'];
    rmSync(tempDir, { recursive: true, force: true });
  });

  async function seedAssignment(studentId = STUDENT.id, supervisorId = TEACHER.id) {
    const subject = await test.prisma.subject.create({
      data: {
        title: 'Dossier PFE test',
        description: 'Description détaillée suffisamment longue pour le test.',
        problem: 'Problématique détaillée suffisamment longue.',
        objectives: 'Objectifs détaillés suffisamment longs.',
        expectedResults: 'Résultats attendus suffisamment longs.',
        domain: 'Génie logiciel',
        status: 'validated',
        supervisorId,
        academicYearId: 'au-2026-2027',
      },
    });
    return test.prisma.assignment.create({
      data: {
        subjectId: subject.id,
        studentId,
        supervisorId,
        academicYearId: 'au-2026-2027',
        status: 'active',
      },
    });
  }

  it('dépose les 3 documents par les bons acteurs, vérifie complétude, streaming PDF et droits', async () => {
    const assignment = await seedAssignment();

    // Au départ : incomplet (0/3).
    const initial = await test.call(ADMIN, 'get', `/dossiers/${assignment.id}`);
    expect(initial.status).toBe(200);
    expect(initial.body.complete).toBe(false);
    expect(initial.body.documents.every((d: { present: boolean }) => !d.present)).toBe(true);

    // Mauvais type pour l'acteur sur son propre dossier : 403 AUTH_FORBIDDEN.
    const studentAuth = await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'authorization')
      .attach('file', VALID_PDF, 'autorisation.pdf');
    expect(studentAuth.status).toBe(403);
    expect(studentAuth.body.code).toBe('AUTH_FORBIDDEN');

    const teacherThesis = await test
      .request(TEACHER, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'thesis')
      .attach('file', VALID_PDF, 'memoire.pdf');
    expect(teacherThesis.status).toBe(403);

    // Tiers hors portée : 404.
    const colleagueUpload = await test
      .request(COLLEAGUE, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'authorization')
      .attach('file', VALID_PDF, 'autorisation.pdf');
    expect(colleagueUpload.status).toBe(404);

    // Fichier invalide (pas %PDF-) : 422 PFE_IRIS_INVALID_PDF.
    const invalidPdf = await test
      .request(TEACHER, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'authorization')
      .attach('file', FAKE_PDF, 'faux.pdf');
    expect(invalidPdf.status).toBe(422);
    expect(invalidPdf.body.code).toBe('PFE_IRIS_INVALID_PDF');

    // Dépôts valides par les bons acteurs.
    const authRes = await test
      .request(TEACHER, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'authorization')
      .attach('file', VALID_PDF, 'autorisation.pdf');
    expect(authRes.status).toBe(201);
    expect(authRes.body).toMatchObject({
      type: 'authorization',
      version: 1,
      uploadedBy: TEACHER.id,
    });
    expect(authRes.body.storageKey).toBeUndefined();

    const thesisRes = await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'thesis')
      .attach('file', VALID_PDF, 'memoire.pdf');
    expect(thesisRes.status).toBe(201);

    // Toujours incomplet tant que le rapport de plagiat manque.
    expect((await test.call(ADMIN, 'get', '/dossiers?complete=false')).body.data).toHaveLength(1);
    expect((await test.call(ADMIN, 'get', '/dossiers?complete=true')).body.data).toHaveLength(0);

    const plagiarismRes = await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'plagiarism_report')
      .attach('file', VALID_PDF, 'plagiat.pdf');
    expect(plagiarismRes.status).toBe(201);

    // Maintenant complet (3/3).
    const completed = await test.call(STUDENT, 'get', `/dossiers/${assignment.id}`);
    expect(completed.body.complete).toBe(true);
    expect((await test.call(ADMIN, 'get', '/dossiers?complete=true')).body.data).toHaveLength(1);

    // Portée des listes.
    expect((await test.call(OTHER_STUDENT, 'get', '/dossiers')).body.data).toHaveLength(0);
    expect((await test.call(COLLEAGUE, 'get', '/dossiers')).body.data).toHaveLength(0);
    expect((await test.call(TEACHER, 'get', '/dossiers')).body.data).toHaveLength(1);

    // Téléchargement PDF autorisé pour étudiant, encadrant et admin ; 404 pour tiers.
    const versionId = thesisRes.body.id as string;
    const download = await test.call(ADMIN, 'get', `/document-versions/${versionId}/content`);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('application/pdf');
    expect(download.headers['x-content-type-options']).toBe('nosniff');

    expect(
      (await test.call(STUDENT, 'get', `/document-versions/${versionId}/content`)).status,
    ).toBe(200);
    expect(
      (await test.call(TEACHER, 'get', `/document-versions/${versionId}/content`)).status,
    ).toBe(200);
    expect(
      (await test.call(COLLEAGUE, 'get', `/document-versions/${versionId}/content`)).status,
    ).toBe(404);
    expect(
      (await test.call(OTHER_STUDENT, 'get', `/document-versions/${versionId}/content`)).status,
    ).toBe(404);
  });

  it('numérote les remplacements en append-only et bloque dès qu’une soutenance est programmée', async () => {
    const assignment = await seedAssignment();

    const v1 = await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'thesis')
      .attach('file', VALID_PDF, 'memoire-v1.pdf');
    expect(v1.status).toBe(201);
    expect(v1.body.version).toBe(1);

    const v2 = await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'thesis')
      .attach('file', VALID_PDF, 'memoire-v2.pdf');
    expect(v2.status).toBe(201);
    expect(v2.body.version).toBe(2);

    // Programmation d'une soutenance : remplacement bloqué (409).
    await test.prisma.defense.create({
      data: {
        assignmentId: assignment.id,
        roomId: 'sal-c101',
        startsAt: new Date('2027-06-15T09:00:00Z'),
        endsAt: new Date('2027-06-15T10:00:00Z'),
        status: 'scheduled',
      },
    });

    const blocked = await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'thesis')
      .attach('file', VALID_PDF, 'memoire-v3.pdf');
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('PFE_IRIS_INVALID_TRANSITION');
  });

  it('rouvre le remplacement après annulation de soutenance, autorise la lecture jury et trace l’historique admin (US-29, US-30)', async () => {
    const assignment = await seedAssignment();

    const authV1 = await test
      .request(TEACHER, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'authorization')
      .attach('file', VALID_PDF, 'auth-v1.pdf');
    const thesisV1 = await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'thesis')
      .attach('file', VALID_PDF, 'memoire-v1.pdf');
    expect(authV1.status).toBe(201);
    expect(thesisV1.status).toBe(201);

    // Soutenance programmée avec COLLEAGUE comme membre du jury : lecture/téléchargement autorisés pour le jury.
    const defense = await test.prisma.defense.create({
      data: {
        assignmentId: assignment.id,
        roomId: 'sal-c101',
        startsAt: new Date('2027-06-15T09:00:00Z'),
        endsAt: new Date('2027-06-15T10:00:00Z'),
        status: 'scheduled',
        jury: { create: [{ teacherId: COLLEAGUE.id, isPresident: true }] },
      },
    });
    expect((await test.call(COLLEAGUE, 'get', `/dossiers/${assignment.id}`)).status).toBe(200);
    expect((await test.call(COLLEAGUE, 'get', '/dossiers')).body.data).toHaveLength(1);
    expect(
      (await test.call(COLLEAGUE, 'get', `/document-versions/${thesisV1.body.id}/content`)).status,
    ).toBe(200);

    // Annulation de la soutenance : remplacement rouvert (v2) ; un non-jury ne voit plus le dossier.
    await test.prisma.defense.update({
      where: { id: defense.id },
      data: { status: 'cancelled', cancelledReason: 'Report de test.' },
    });
    expect((await test.call(COLLEAGUE, 'get', `/dossiers/${assignment.id}`)).status).toBe(404);

    // Deux dépôts concurrents après réouverture : versions distinctes 2 et 3.
    const [r2, r3] = await Promise.all([
      test
        .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
        .field('type', 'thesis')
        .attach('file', VALID_PDF, 'memoire-v2a.pdf'),
      test
        .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
        .field('type', 'thesis')
        .attach('file', VALID_PDF, 'memoire-v2b.pdf'),
    ]);
    expect([r2.status, r3.status]).toEqual([201, 201]);
    expect([r2.body.version, r3.body.version].sort((a, b) => a - b)).toEqual([2, 3]);

    // Historique chronologique réservé à administration (403 pour étudiant/enseignant, 404 UUID inconnu).
    expect((await test.call(STUDENT, 'get', `/dossiers/${assignment.id}/history`)).status).toBe(
      403,
    );
    expect((await test.call(TEACHER, 'get', `/dossiers/${assignment.id}/history`)).status).toBe(
      403,
    );
    expect((await test.call(ADMIN, 'get', '/dossiers/pas-un-uuid/history')).status).toBe(404);

    const history = await test.call(ADMIN, 'get', `/dossiers/${assignment.id}/history`);
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(4);
    expect(
      history.body.data
        .filter((v: { type: string }) => v.type === 'thesis')
        .map((v: { version: number }) => v.version),
    ).toEqual([1, 2, 3]);
    expect(
      history.body.data.every((v: { storageKey?: string }) => v.storageKey === undefined),
    ).toBe(true);
  });
});
