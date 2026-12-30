import type { Student, Teacher } from '@estin/core-data-contracts';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, STUDENT, TEACHER, createTestApp, type TestApp } from '../testing/test-app.js';
import { PDF_CONTENT_TYPE, XLSX_CONTENT_TYPE } from './exports.types.js';

function makeStudent(
  overrides: Partial<Student> & Pick<Student, 'id' | 'firstName' | 'lastName'>,
): Student {
  return {
    registrationNumber: '20229999',
    sex: 'F',
    institutionalEmail: `${overrides.id}@estin.test`,
    departmentId: 'dep-0002',
    cohortId: 'pro-2026-3cs-ia',
    groupId: 'grp-2026-3cs-ia-g1',
    academicYearId: 'au-2026-2027',
    level: '3CS',
    status: 'enrolled',
    entryYear: 2022,
    ...overrides,
  };
}

function makeTeacher(
  overrides: Partial<Teacher> & Pick<Teacher, 'id' | 'firstName' | 'lastName'>,
): Teacher {
  return {
    staffNumber: `EMP-${overrides.id}`,
    title: 'Dr',
    sex: 'F',
    institutionalEmail: `${overrides.id}@estin.test`,
    departmentId: 'dep-0002',
    grade: 'MCA',
    employmentStatus: 'permanent',
    domains: ['IA'],
    active: true,
    ...overrides,
  };
}

describe('exports XLSX et PDF (US-24, US-41)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    test.reference.reset();
    await test.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        pfe_iris.defense_report_versions,
        pfe_iris.jury_members,
        pfe_iris.defenses,
        pfe_iris.document_versions,
        pfe_iris.documents,
        pfe_iris.assignments,
        pfe_iris.applications,
        pfe_iris.subject_events,
        pfe_iris.subjects,
        pfe_iris.notifications,
        pfe_iris.audit_events
      CASCADE
    `);
  });

  afterAll(async () => {
    await test.app.close();
  });

  it('refuse l’export aux rôles non administration', async () => {
    expect((await test.call(undefined, 'get', '/exports/assignments?format=xlsx')).status).toBe(
      401,
    );
    expect((await test.call(STUDENT, 'get', '/exports/assignments?format=xlsx')).status).toBe(403);
    expect((await test.call(TEACHER, 'get', '/exports/subjects?format=pdf')).status).toBe(403);
  });

  it('renvoie 404 PFE_IRIS_EMPTY_EXPORT sans fichier si aucun résultat ne correspond aux filtres', async () => {
    const res = await test.call(ADMIN, 'get', '/exports/assignments?format=xlsx&q=inexistant');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ code: 'PFE_IRIS_EMPTY_EXPORT' });
    expect(res.headers['content-disposition']).toBeUndefined();

    const pdfRes = await test.call(ADMIN, 'get', '/exports/subjects?format=pdf&status=closed');
    expect(pdfRes.status).toBe(404);
    expect(pdfRes.body).toMatchObject({ code: 'PFE_IRIS_EMPTY_EXPORT' });
  });

  it('exporte les affectations filtrées en XLSX avec accents français', async () => {
    test.reference.students = [
      makeStudent({
        id: 'etu-0083',
        firstName: 'Léa',
        lastName: 'Bélaid',
        departmentId: 'dep-0002',
      }),
      makeStudent({
        id: 'etu-0084',
        firstName: 'Yacine',
        lastName: 'Kaci',
        departmentId: 'dep-0003',
      }),
    ];
    test.reference.teachers = [
      makeTeacher({
        id: 'ens-0009',
        firstName: 'Samira',
        lastName: 'Amrani',
        departmentId: 'dep-0002',
      }),
    ];

    const s1 = await test.prisma.subject.create({
      data: {
        title: 'Détection d’anomalies réseau avancée',
        description: 'Description complète avec accents.',
        problem: 'Problématique réseau.',
        objectives: 'Objectifs mesurables.',
        expectedResults: 'Prototype évalué.',
        domain: 'Cybersécurité',
        status: 'validated',
        supervisorId: 'ens-0009',
        academicYearId: 'au-2026-2027',
      },
    });
    const s2 = await test.prisma.subject.create({
      data: {
        title: 'Planification automatique des soutenances',
        description: 'Description complète.',
        problem: 'Problématique planning.',
        objectives: 'Objectifs.',
        expectedResults: 'Prototype.',
        domain: 'IA',
        status: 'validated',
        supervisorId: 'ens-0009',
        academicYearId: 'au-2026-2027',
      },
    });

    await test.prisma.assignment.createMany({
      data: [
        {
          subjectId: s1.id,
          studentId: 'etu-0083',
          supervisorId: 'ens-0009',
          academicYearId: 'au-2026-2027',
          status: 'active',
        },
        {
          subjectId: s2.id,
          studentId: 'etu-0084',
          supervisorId: 'ens-0009',
          academicYearId: 'au-2026-2027',
          status: 'active',
        },
      ],
    });

    const response = await test
      .request(ADMIN, 'get', '/exports/assignments?format=xlsx&departmentId=dep-0002')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain(XLSX_CONTENT_TYPE);
    expect(response.headers['content-disposition']).toMatch(
      /attachment; filename="pfe-iris_assignments_\d{4}-\d{2}-\d{2}\.xlsx"/,
    );
    expect(response.headers['x-content-type-options']).toBe('nosniff');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(response.body as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('Affectations');
    expect(sheet).toBeDefined();
    // 3 lignes en-tête/titre + 1 ligne colonnes + 1 seule ligne de données filtrée (dep-0002)
    expect(sheet?.rowCount).toBe(5);
    expect(String(sheet?.getCell(5, 1).value)).toContain('Bélaid Léa');
    expect(String(sheet?.getCell(5, 2).value)).toBe('Détection d’anomalies réseau avancée');
    expect(String(sheet?.getCell(5, 3).value)).toBe('Cybersécurité');
  });

  it('exporte les sujets, dossiers et soutenances en PDF filtré', async () => {
    const subject = await test.prisma.subject.create({
      data: {
        title: 'Optimisation énergétique des bâtiments',
        description: 'Étude et modélisation thermique.',
        problem: 'Réduire la consommation.',
        objectives: 'Objectifs mesurables.',
        expectedResults: 'Modèle validé.',
        domain: 'Énergie',
        status: 'validated',
        supervisorId: 'ens-0009',
        academicYearId: 'au-2026-2027',
      },
    });
    const assignment = await test.prisma.assignment.create({
      data: {
        subjectId: subject.id,
        studentId: 'etu-0083',
        supervisorId: 'ens-0009',
        academicYearId: 'au-2026-2027',
        status: 'active',
      },
    });
    await test.prisma.defense.create({
      data: {
        assignmentId: assignment.id,
        roomId: 'sal-c101',
        startsAt: new Date('2027-06-21T09:00:00Z'),
        endsAt: new Date('2027-06-21T10:00:00Z'),
        status: 'scheduled',
        jury: {
          create: [
            { teacherId: 'ens-0009', isPresident: true },
            { teacherId: 'ens-0001', isPresident: false },
            { teacherId: 'ens-0002', isPresident: false },
          ],
        },
      },
    });

    const parseBinary = (
      res: NodeJS.ReadableStream,
      cb: (e: Error | null, data?: Buffer) => void,
    ) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    };

    const subjectsPdf = await test
      .request(ADMIN, 'get', '/exports/subjects?format=pdf&status=validated&q=energetique')
      .buffer(true)
      .parse(parseBinary);
    expect(subjectsPdf.status).toBe(200);
    expect(subjectsPdf.headers['content-type']).toContain(PDF_CONTENT_TYPE);
    expect((subjectsPdf.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const dossiersIncomplete = await test
      .request(ADMIN, 'get', '/exports/dossiers?format=pdf&complete=false')
      .buffer(true)
      .parse(parseBinary);
    expect(dossiersIncomplete.status).toBe(200);
    expect((dossiersIncomplete.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const dossiersCompleteEmpty = await test.call(
      ADMIN,
      'get',
      '/exports/dossiers?format=pdf&complete=true',
    );
    expect(dossiersCompleteEmpty.status).toBe(404);
    expect(dossiersCompleteEmpty.body).toMatchObject({ code: 'PFE_IRIS_EMPTY_EXPORT' });

    const defensesPdf = await test
      .request(ADMIN, 'get', '/exports/defenses?format=pdf&status=scheduled')
      .buffer(true)
      .parse(parseBinary);
    expect(defensesPdf.status).toBe(200);
    expect((defensesPdf.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
