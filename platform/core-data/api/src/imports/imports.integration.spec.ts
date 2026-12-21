import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { bearer, createTestApp, PREFIX, type TestApp } from '../testing/test-app.js';

describe('@estin/core-data-api — import CSV étudiants (Lot 2)', () => {
  let app: INestApplication;
  let tokens: TestApp['tokens'];
  let prisma: PrismaService;

  const admin = (): string => bearer(tokens, 'adm-0001');
  const teacher = (): string => bearer(tokens, 'ens-0010');
  const student = (): string => bearer(tokens, 'etu-0083');

  const postCsv = (path: string, csv: string, token?: string) => {
    const call = request(app.getHttpServer())
      .post(`${PREFIX}${path}`)
      .set('Content-Type', 'text/csv')
      .send(csv);
    return token === undefined ? call : call.set('Authorization', token);
  };

  const getJson = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).get(`${PREFIX}${path}`);
    return token === undefined ? call : call.set('Authorization', token);
  };

  const header =
    'registrationNumber;lastName;firstName;lastNameAr;firstNameAr;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status';

  const validCsv = [
    header,
    '2024-9001;Ait Ali;Nora;آيت علي;نورة;F;2005-01-10;Bejaia;nora.ait-ali@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    '2024-9002;Brahimi;Yacine;براهيمي;ياسين;M;2004-03-22;Alger;yacine.brahimi@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
  ].join('\n');

  const invalidCsv = [
    header,
    '2024-9101;Mansour;Hana;; ;F;2005-05-05;Alger;hana.mansour@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    'BAD-MATRICULE;Zerrouki;Nadir;; ;M;2005-01-01;Alger;nadir.zerrouki@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    '2024-9103;Amrani;Salma;; ;F;2005-02-30;Alger;salma.amrani@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    '2024-9104;Belkacem;Omar;; ;M;2005-04-04;Alger;omar.belkacem@etu.estin.test;2024;au-2026-2027;pro-9999-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    '2024-9105;Saadi;Meriem;; ;F;2005-06-06;Alger;meriem.saadi@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-cyb-g1;enrolled',
    '2024-9101;Doublon;Test;; ;M;2005-07-07;Alger;doublon.test@etu.estin.test;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
    '2024-9106;Email;Mauvais;; ;M;2005-08-08;Alger;pas-un-email;2024;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled',
  ].join('\n');

  const cleanup = async (): Promise<void> => {
    await prisma.enrollment.deleteMany({
      where: { student: { registrationNumber: { startsWith: '2024-9' } } },
    });
    await prisma.student.deleteMany({ where: { registrationNumber: { startsWith: '2024-9' } } });
    await prisma.enrollment.deleteMany({
      where: { student: { registrationNumber: { startsWith: '2023-' } } },
    });
    await prisma.student.deleteMany({ where: { registrationNumber: { startsWith: '2023-' } } });
    await prisma.importJob.deleteMany({
      where: { kind: 'students', fileName: { startsWith: 'test-import' } },
    });
  };

  beforeAll(async () => {
    const testApp = await createTestApp();
    app = testApp.app;
    tokens = testApp.tokens;
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  it('refuse sans jeton (401) et refuse un rôle non administration (403)', async () => {
    const noAuth = await postCsv(
      '/imports/students?dryRun=true&fileName=test-import-auth.csv',
      validCsv,
    );
    expect(noAuth.status).toBe(401);
    expect(noAuth.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });

    const forbidden = await postCsv(
      '/imports/students?dryRun=true&fileName=test-import-auth.csv',
      validCsv,
      teacher(),
    );
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });

    const forbiddenStudent = await postCsv(
      '/imports/students?dryRun=true&fileName=test-import-auth.csv',
      validCsv,
      student(),
    );
    expect(forbiddenStudent.status).toBe(403);
  });

  it('dry-run valide sans écrire dans les tables métier', async () => {
    const beforeStudents = await prisma.student.count();
    const beforeEnrollments = await prisma.enrollment.count();

    const response = await postCsv(
      '/imports/students?dryRun=true&fileName=test-import-dryrun.csv',
      validCsv,
      admin(),
    ).expect(200);
    expect(response.body.data).toMatchObject({
      dryRun: true,
      mode: 'partial',
      status: 'validated',
      totalRows: 2,
      createdRows: 2,
      updatedRows: 0,
      skippedRows: 0,
      errorCount: 0,
    });
    expect(response.body.data.id).toMatch(/^imp-[0-9]{4}$/);
    expect(response.body.data.errors).toEqual([]);

    expect(await prisma.student.count()).toBe(beforeStudents);
    expect(await prisma.enrollment.count()).toBe(beforeEnrollments);

    const report = await getJson(`/imports/${response.body.data.id}`, admin()).expect(200);
    expect(report.body.data.id).toBe(response.body.data.id);
    expect(report.body.data.dryRun).toBe(true);
  });

  it('apply crée les étudiants et inscriptions (mode partial)', async () => {
    const response = await postCsv(
      '/imports/students?dryRun=false&mode=partial&fileName=test-import-apply.csv',
      validCsv,
      admin(),
    ).expect(200);
    expect(response.body.data).toMatchObject({
      dryRun: false,
      mode: 'partial',
      status: 'completed',
      totalRows: 2,
      createdRows: 2,
      updatedRows: 0,
      skippedRows: 0,
      errorCount: 0,
    });

    const s1 = await prisma.student.findUnique({
      where: { registrationNumber: '2024-9001' },
      include: { enrollments: true },
    });
    expect(s1?.lastName).toBe('Ait Ali');
    expect(s1?.enrollments[0]).toMatchObject({
      academicYearId: 'au-2026-2027',
      cohortId: 'pro-2026-1cs-ia',
      groupId: 'grp-2026-1cs-ia-g1',
      status: 'enrolled',
    });

    const list = await getJson('/students?q=Ait', admin()).expect(200);
    expect(
      list.body.data.some(
        (s: { registrationNumber: string }) => s.registrationNumber === '2024-9001',
      ),
    ).toBe(true);
  });

  it("rapport d'erreurs ligne par ligne et mode partial applique les lignes valides", async () => {
    const response = await postCsv(
      '/imports/students?dryRun=false&mode=partial&fileName=test-import-errors.csv',
      invalidCsv,
      admin(),
    ).expect(200);
    const data = response.body.data;
    expect(data.totalRows).toBe(7);
    expect(data.createdRows).toBe(1);
    expect(data.skippedRows).toBe(6);
    expect(data.errorCount).toBeGreaterThanOrEqual(5);
    const cols = data.errors.map((e: { column?: string }) => e.column);
    expect(cols).toEqual(
      expect.arrayContaining([
        'registrationNumber',
        'birthDate',
        'cohortId',
        'groupId',
        'institutionalEmail',
      ]),
    );
    expect(data.errors.some((e: { message: string }) => e.message.includes('doublon'))).toBe(true);

    const created = await prisma.student.findUnique({ where: { registrationNumber: '2024-9101' } });
    expect(created).not.toBeNull();
    expect(
      await prisma.student.findUnique({ where: { registrationNumber: '2024-9103' } }),
    ).toBeNull();
  });

  it('idempotence: réimporter le même fichier ne crée pas de doublon', async () => {
    const first = await postCsv(
      '/imports/students?dryRun=false&mode=partial&fileName=test-import-idem.csv',
      validCsv,
      admin(),
    ).expect(200);
    expect(first.body.data.createdRows).toBe(2);
    const countAfterFirst = await prisma.student.count();

    const second = await postCsv(
      '/imports/students?dryRun=false&mode=partial&fileName=test-import-idem.csv',
      validCsv,
      admin(),
    ).expect(200);
    expect(second.body.data.createdRows).toBe(0);
    expect(second.body.data.updatedRows).toBe(2);
    expect(second.body.data.errorCount).toBe(0);
    expect(await prisma.student.count()).toBe(countAfterFirst);
  });

  it('mode atomic: rollback complet à la première erreur', async () => {
    const before = await prisma.student.count();
    const response = await postCsv(
      '/imports/students?dryRun=false&mode=atomic&fileName=test-import-atomic.csv',
      invalidCsv,
      admin(),
    ).expect(200);
    expect(response.body.data).toMatchObject({
      dryRun: false,
      mode: 'atomic',
      status: 'failed',
      totalRows: 7,
      createdRows: 0,
      updatedRows: 0,
      skippedRows: 7,
    });
    expect(response.body.data.errorCount).toBeGreaterThan(0);
    expect(await prisma.student.count()).toBe(before);
    expect(
      await prisma.student.findUnique({ where: { registrationNumber: '2024-9101' } }),
    ).toBeNull();
  });

  it('GET /imports/{id} renvoie 404 pour un import inconnu', async () => {
    const response = await getJson('/imports/imp-9999', admin()).expect(404);
    expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
  });

  it('refuse un CSV sans en-tête obligatoire (422)', async () => {
    const bad = 'registrationNumber;lastName\n2024-9999;Test';
    const response = await postCsv(
      '/imports/students?dryRun=true&fileName=test-import-bad.csv',
      bad,
      admin(),
    ).expect(422);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(Array.isArray(response.body.detail?.fields)).toBe(true);
    expect(response.body.detail.fields.some((f: { rule: string }) => f.rule === 'REQUIRED')).toBe(
      true,
    );
  });

  it('importe un fichier de 1000 lignes (performance smoke)', async () => {
    const csv = readFileSync(
      new URL('../../../data/fixtures/import/students-1000.csv', import.meta.url),
      'utf8',
    );
    const before = Date.now();
    const response = await postCsv(
      '/imports/students?dryRun=false&mode=partial&fileName=test-import-1000.csv',
      csv,
      admin(),
    ).expect(200);
    const elapsed = Date.now() - before;
    expect(response.body.data.totalRows).toBe(1000);
    expect(response.body.data.createdRows).toBe(1000);
    expect(response.body.data.errorCount).toBe(0);
    console.log(`[import-1000] elapsedMs=${elapsed}`);
    expect(elapsed).toBeLessThan(30000);
  });
});
