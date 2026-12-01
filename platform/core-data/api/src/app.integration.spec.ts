import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from './prisma/prisma.service.js';
import {
  ACADEMIC_YEAR_LIST_SCHEMA,
  DEPARTMENT_LIST_SCHEMA,
  validateError,
  validateInline,
  validateSchema,
  type ValidationResult,
} from './testing/contract.js';
import { bearer, createTestApp, PREFIX, type TestApp } from './testing/test-app.js';

interface GoldenEntry {
  readonly name: string;
  readonly path: string;
}

function expectValid(result: ValidationResult): void {
  expect(result.errors ?? []).toEqual([]);
  expect(result.valid).toBe(true);
}

describe('@estin/core-data-api — intégration (PostgreSQL peuplé)', () => {
  let app: INestApplication;
  let tokens: TestApp['tokens'];
  let prisma: PrismaService;

  const admin = (): string => bearer(tokens, 'adm-0001');
  const teacher = (): string => bearer(tokens, 'ens-0010');
  const departmentHead = (): string => bearer(tokens, 'ens-0009');
  const student = (): string => bearer(tokens, 'etu-0083');

  const get = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).get(`${PREFIX}${path}`);
    return token === undefined ? call : call.set('Authorization', token);
  };

  beforeAll(async () => {
    const testApp = await createTestApp();
    app = testApp.app;
    tokens = testApp.tokens;
    prisma = app.get(PrismaService);
    // La suite suppose la base peuplée par `pnpm --filter @estin/core-data-api db:setup`.
    expect(await prisma.student.count()).toBe(106);
    expect(await prisma.enrollment.count()).toBe(106);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('authentification et rôles', () => {
    it('refuse un appel sans jeton (401 AUTH_TOKEN_MISSING)', async () => {
      const response = await get('/departments').expect(401);
      expect(response.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
      expectValid(validateError(response.body));
    });

    it('refuse un jeton expiré (401 AUTH_TOKEN_EXPIRED)', async () => {
      const expired = bearer(tokens, 'ens-0010', {}, { expiresInSeconds: -60 });
      const response = await get('/departments', expired).expect(401);
      expect(response.body).toMatchObject({ code: 'AUTH_TOKEN_EXPIRED' });
      expectValid(validateError(response.body));
    });

    it('refuse un compte sans rôle (403 AUTH_FORBIDDEN)', async () => {
      const response = await get('/departments', bearer(tokens, 'tst-0001')).expect(403);
      expect(response.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
      expectValid(validateError(response.body));
    });

    it('refuse la liste des étudiants à un étudiant (403)', async () => {
      const response = await get('/students', student()).expect(403);
      expect(response.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
      expectValid(validateError(response.body));
    });

    it('refuse la fiche d’un autre étudiant à un étudiant (403)', async () => {
      const response = await get('/students/etu-0091', student()).expect(403);
      expect(response.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
      expectValid(validateError(response.body));
    });
  });

  describe('départements et années universitaires', () => {
    it('GET /departments renvoie les 3 départements dans l’ordre de la maquette', async () => {
      const response = await get('/departments', teacher()).expect(200);
      expect(response.body.data.map((item: { id: string }) => item.id)).toEqual([
        'dep-0001',
        'dep-0002',
        'dep-0003',
      ]);
      expectValid(validateInline(DEPARTMENT_LIST_SCHEMA, response.body));
    });

    it('GET /departments/dep-0002 renvoie le chef ens-0009', async () => {
      const response = await get('/departments/dep-0002', admin()).expect(200);
      expect(response.body).toEqual({
        id: 'dep-0002',
        code: 'IA',
        name: 'Département intelligence artificielle et science des données',
        headTeacherId: 'ens-0009',
      });
      expectValid(validateSchema('Department', response.body));
    });

    it('GET /departments/dep-9999 renvoie 404 RESOURCE_NOT_FOUND', async () => {
      const response = await get('/departments/dep-9999', admin()).expect(404);
      expect(response.body).toMatchObject({
        code: 'RESOURCE_NOT_FOUND',
        detail: { id: 'dep-9999' },
      });
      expectValid(validateError(response.body));
    });

    it('GET /academic-years renvoie les 2 années, la plus récente d’abord', async () => {
      const response = await get('/academic-years', teacher()).expect(200);
      expect(response.body.data.map((item: { id: string }) => item.id)).toEqual([
        'au-2026-2027',
        'au-2025-2026',
      ]);
      expectValid(validateInline(ACADEMIC_YEAR_LIST_SCHEMA, response.body));
    });

    it('GET /academic-years/au-2026-2027 contient ses 2 semestres', async () => {
      const response = await get('/academic-years/au-2026-2027', admin()).expect(200);
      expect(response.body.semesters.map((semester: { number: number }) => semester.number)).toEqual([
        1, 2,
      ]);
      expectValid(validateSchema('AcademicYear', response.body));
    });
  });

  describe('promotions', () => {
    it('GET /cohorts?level=3CS&departmentId=dep-0002 renvoie pro-2026-3cs-ia', async () => {
      const response = await get(
        '/cohorts?level=3CS&departmentId=dep-0002',
        teacher(),
      ).expect(200);
      expect(response.body.pagination).toEqual({
        page: 1,
        pageSize: 20,
        totalItems: 1,
        totalPages: 1,
      });
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0]).toMatchObject({
        id: 'pro-2026-3cs-ia',
        code: '3CS-IA',
        level: '3CS',
        cycle: 'higher',
        departmentId: 'dep-0002',
        academicYearId: 'au-2026-2027',
        studentCount: 8,
      });
      expect(response.body.data[0].groups).toHaveLength(1);
      expectValid(validateSchema('CohortPage', response.body));
    });

    it('GET /cohorts/pro-2026-3cs-ia expose les groupes et studentCount', async () => {
      const response = await get('/cohorts/pro-2026-3cs-ia', admin()).expect(200);
      expect(response.body.groups).toEqual([
        { id: 'grp-2026-3cs-ia-g1', code: 'G1', label: 'Groupe 1' },
      ]);
      expect(response.body.studentCount).toBe(8);
      expectValid(validateSchema('Cohort', response.body));
    });

    it('GET /cohorts/pro-9999-3cs-ia renvoie 404', async () => {
      const response = await get('/cohorts/pro-9999-3cs-ia', admin()).expect(404);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
      expectValid(validateError(response.body));
    });
  });

  describe('salles', () => {
    it('GET /rooms?type=lecture_hall ne renvoie que des amphis', async () => {
      const response = await get('/rooms?type=lecture_hall', teacher()).expect(200);
      expect(response.body.data.map((room: { id: string }) => room.id)).toEqual([
        'sal-amphi-a',
        'sal-amphi-b',
      ]);
      expect(
        response.body.data.every((room: { type: string }) => room.type === 'lecture_hall'),
      ).toBe(true);
      expectValid(validateSchema('RoomPage', response.body));
    });

    it('GET /rooms?minCapacity=100 et ?capacity=100 donnent les mêmes salles', async () => {
      const byMin = await get('/rooms?minCapacity=100', admin()).expect(200);
      const byAlias = await get('/rooms?capacity=100', admin()).expect(200);
      expect(
        byMin.body.data.every((room: { capacity: number }) => room.capacity >= 100),
      ).toBe(true);
      expect(byAlias.body.data.map((room: { id: string }) => room.id)).toEqual(
        byMin.body.data.map((room: { id: string }) => room.id),
      );
    });

    it('GET /rooms/sal-c101 renvoie la salle de TP du contrat', async () => {
      const response = await get('/rooms/sal-c101', admin()).expect(200);
      expect(response.body).toEqual({
        id: 'sal-c101',
        code: 'C101',
        label: 'Salle de TP C101',
        building: 'Bloc C',
        floor: 1,
        type: 'computer_lab',
        capacity: 24,
        examCapacity: 12,
        equipment: ['computers', 'projector', 'air_conditioning'],
        accessible: true,
        active: true,
      });
      expectValid(validateSchema('Room', response.body));
    });

    it('GET /rooms/sal-b204 expose une salle hors service', async () => {
      const response = await get('/rooms/sal-b204', admin()).expect(200);
      expect(response.body.active).toBe(false);
    });

    it('GET /rooms/sal-zzzz renvoie 404', async () => {
      const response = await get('/rooms/sal-zzzz', admin()).expect(404);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
      expectValid(validateError(response.body));
    });
  });

  describe('enseignants', () => {
    it('GET /teachers?pageSize=100 renvoie les 24 enseignants', async () => {
      const response = await get('/teachers?pageSize=100', teacher()).expect(200);
      expect(response.body.pagination).toEqual({
        page: 1,
        pageSize: 100,
        totalItems: 24,
        totalPages: 1,
      });
      expect(response.body.data).toHaveLength(24);
      expectValid(validateSchema('TeacherPage', response.body));
    });

    it('GET /teachers?departmentId=dep-0002 ne renvoie que ce département', async () => {
      const response = await get('/teachers?departmentId=dep-0002&pageSize=100', admin()).expect(
        200,
      );
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(
        response.body.data.every(
          (item: { departmentId: string }) => item.departmentId === 'dep-0002',
        ),
      ).toBe(true);
    });

    it('GET /teachers?q=algebre ignore les accents (Algèbre linéaire)', async () => {
      const response = await get('/teachers?q=algebre', admin()).expect(200);
      expect(response.body.data.map((item: { id: string }) => item.id)).toContain('ens-0002');
    });

    it('GET /teachers/ens-0009 renvoie le chef du département IA', async () => {
      const response = await get('/teachers/ens-0009', admin()).expect(200);
      expect(response.body).toMatchObject({
        id: 'ens-0009',
        staffNumber: 'ENS-0009',
        title: 'Pr',
        lastName: 'Saidi',
        firstName: 'Idir',
        departmentId: 'dep-0002',
        grade: 'PR',
        employmentStatus: 'permanent',
        active: true,
      });
      // Le contrat n'expose pas la fonction de chef sur la fiche enseignant : elle se lit sur
      // `GET /departments/dep-0002` (`headTeacherId`).
      expect(Object.keys(response.body)).not.toContain('isDepartmentHead');
      expect(Object.keys(response.body)).not.toContain('headOfDepartmentId');
      expectValid(validateSchema('Teacher', response.body));
    });

    it('GET /teachers/ens-9999 renvoie 404', async () => {
      const response = await get('/teachers/ens-9999', admin()).expect(404);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
      expectValid(validateError(response.body));
    });
  });

  describe('étudiants', () => {
    it('GET /students?level=3CS&departmentId=dep-0002 renvoie 8 étudiants', async () => {
      const response = await get(
        '/students?level=3CS&departmentId=dep-0002',
        teacher(),
      ).expect(200);
      expect(response.body.pagination).toEqual({
        page: 1,
        pageSize: 20,
        totalItems: 8,
        totalPages: 1,
      });
      expect(response.body.data).toHaveLength(8);
      expectValid(validateSchema('StudentPage', response.body));
    });

    it('GET /students/etu-0083 renvoie la fiche complète pour l’administration', async () => {
      const response = await get('/students/etu-0083', admin()).expect(200);
      expect(response.body).toMatchObject({
        id: 'etu-0083',
        registrationNumber: '2022-0001',
        lastName: 'Ouali',
        firstName: 'Karim',
        sex: 'M',
        birthDate: '2003-07-01',
        birthPlace: 'Alger',
        institutionalEmail: 'karim.ouali@etu.estin.test',
        cohortId: 'pro-2026-3cs-ia',
        groupId: 'grp-2026-3cs-ia-g1',
        level: '3CS',
        departmentId: 'dep-0002',
        academicYearId: 'au-2026-2027',
        entryYear: 2022,
        status: 'enrolled',
      });
      expectValid(validateSchema('Student', response.body));
    });

    it('un enseignant ne reçoit ni birthDate ni birthPlace', async () => {
      const response = await get('/students/etu-0083', teacher()).expect(200);
      expect(Object.keys(response.body)).not.toContain('birthDate');
      expect(Object.keys(response.body)).not.toContain('birthPlace');
      expect(response.body.lastName).toBe('Ouali');
      expectValid(validateSchema('Student', response.body));
    });

    it('un chef de département ne reçoit ni birthDate ni birthPlace', async () => {
      const response = await get('/students/etu-0083', departmentHead()).expect(200);
      expect(Object.keys(response.body)).not.toContain('birthDate');
      expect(Object.keys(response.body)).not.toContain('birthPlace');
    });

    it('un étudiant reçoit ses propres champs sensibles', async () => {
      const response = await get('/students/etu-0083', student()).expect(200);
      expect(response.body.birthDate).toBe('2003-07-01');
      expect(response.body.birthPlace).toBe('Alger');
    });

    it('la liste des étudiants filtre aussi les champs sensibles', async () => {
      const response = await get(
        '/students?level=3CS&departmentId=dep-0002',
        teacher(),
      ).expect(200);
      expect(
        response.body.data.every(
          (item: Record<string, unknown>) =>
            !Object.keys(item).includes('birthDate') &&
            !Object.keys(item).includes('birthPlace'),
        ),
      ).toBe(true);
    });

    it('GET /students?status=graduated sans année renvoie 0 (année en cours)', async () => {
      const response = await get('/students?status=graduated', admin()).expect(200);
      expect(response.body.pagination.totalItems).toBe(0);
      expect(response.body.data).toEqual([]);
    });

    it('GET /students?status=graduated&academicYearId=au-2025-2026 renvoie 8 diplômés', async () => {
      const response = await get(
        '/students?status=graduated&academicYearId=au-2025-2026',
        admin(),
      ).expect(200);
      expect(response.body.pagination.totalItems).toBe(8);
      expect(response.body.data).toHaveLength(8);
    });

    it('GET /students?ids=… préserve l’ordre demandé', async () => {
      const response = await get('/students?ids=etu-0083,etu-0091', admin()).expect(200);
      expect(response.body.data.map((item: { id: string }) => item.id)).toEqual([
        'etu-0083',
        'etu-0091',
      ]);
    });

    it('GET /students?q=ouali retrouve l’étudiant', async () => {
      const response = await get('/students?q=ouali', admin()).expect(200);
      expect(response.body.data.map((item: { id: string }) => item.id)).toContain('etu-0083');
    });

    it('GET /students?page=99 renvoie une page vide mais le bon total', async () => {
      const response = await get('/students?page=99', admin()).expect(200);
      expect(response.body.data).toEqual([]);
      expect(response.body.pagination).toEqual({
        page: 99,
        pageSize: 20,
        totalItems: 98,
        totalPages: 5,
      });
    });

    it('GET /students/etu-9999 renvoie 404', async () => {
      const response = await get('/students/etu-9999', admin()).expect(404);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
      expectValid(validateError(response.body));
    });
  });

  describe('validation des paramètres', () => {
    it('refuse pageSize > 100 avec detail.fields[].path', async () => {
      const response = await get('/students?pageSize=101', admin()).expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(response.body.detail.fields[0]).toMatchObject({
        path: 'query.pageSize',
        rule: 'MAXIMUM',
      });
      expectValid(validateError(response.body));
    });

    it('refuse une valeur hors énumération', async () => {
      const response = await get('/students?level=4CS', admin()).expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(response.body.detail.fields[0].path).toBe('query.level');
    });

    it('refuse un paramètre inconnu', async () => {
      const response = await get('/rooms?foo=bar', admin()).expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(response.body.detail.fields[0].path).toBe('query.foo');
    });

    it('refuse un identifiant de chemin mal formé', async () => {
      const response = await get('/students/etu-83', admin()).expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(response.body.detail.fields[0].path).toBe('path.studentId');
    });
  });

  describe('non-régression maquette 4011 ↔ service 3333', () => {
    const index = JSON.parse(
      readFileSync(new URL('../test/golden/index.json', import.meta.url), 'utf8'),
    ) as GoldenEntry[];

    it('le jeu de référence couvre les six ressources', () => {
      expect(index.length).toBeGreaterThanOrEqual(12);
    });

    for (const entry of index) {
      it(`GET ${entry.path} est identique à la maquette`, async () => {
        const golden = JSON.parse(
          readFileSync(new URL(`../test/golden/${entry.name}.json`, import.meta.url), 'utf8'),
        ) as unknown;
        const response = await get(entry.path, admin()).expect(200);
        expect(response.body).toEqual(golden);
      });
    }
  });
});
