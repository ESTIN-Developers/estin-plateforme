import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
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
      expect(
        response.body.semesters.map((semester: { number: number }) => semester.number),
      ).toEqual([1, 2]);
      expectValid(validateSchema('AcademicYear', response.body));
    });
  });

  describe('promotions', () => {
    it('GET /cohorts?level=3CS&departmentId=dep-0002 renvoie pro-2026-3cs-ia', async () => {
      const response = await get('/cohorts?level=3CS&departmentId=dep-0002', teacher()).expect(200);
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
      expect(byMin.body.data.every((room: { capacity: number }) => room.capacity >= 100)).toBe(
        true,
      );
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
      const response = await get('/students?level=3CS&departmentId=dep-0002', teacher()).expect(
        200,
      );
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
      const response = await get('/students?level=3CS&departmentId=dep-0002', teacher()).expect(
        200,
      );
      expect(
        response.body.data.every(
          (item: Record<string, unknown>) =>
            !Object.keys(item).includes('birthDate') && !Object.keys(item).includes('birthPlace'),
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

  describe('écriture (contrat v1.0.0)', () => {
    const createdStudents: string[] = [];
    const createdTeachers: string[] = [];
    const createdRooms: string[] = [];

    const server = () => app.getHttpServer();
    const post = (path: string, token?: string, body: unknown = {}) => {
      const call = request(server())
        .post(`${PREFIX}${path}`)
        .send(body as object);
      return token === undefined ? call : call.set('Authorization', token);
    };
    const patch = (path: string, token?: string, body: unknown = {}) => {
      const call = request(server())
        .patch(`${PREFIX}${path}`)
        .send(body as object);
      return token === undefined ? call : call.set('Authorization', token);
    };
    const send = (method: 'POST' | 'PATCH', path: string, token?: string, body: unknown = {}) =>
      method === 'POST' ? post(path, token, body) : patch(path, token, body);

    interface FieldInfo {
      readonly path: string;
      readonly rule: string;
    }
    const fieldMap = (body: { detail?: { fields?: FieldInfo[] } }) =>
      new Map((body.detail?.fields ?? []).map((field) => [field.path, field.rule] as const));

    /** Supprime toutes les données créées par les tests d'écriture (marqueurs dédiés). */
    const cleanupWrites = async (): Promise<void> => {
      const marker = { institutionalEmail: { endsWith: '@ecriture.estin.test' } };
      const studentMarker = {
        OR: [
          marker,
          { institutionalEmail: { endsWith: '@import.estin.test' } },
        ],
      };
      const students = await prisma.student.findMany({
        where: studentMarker,
        select: { id: true },
      });
      const studentIds = [
        ...new Set([...students.map((student) => student.id), ...createdStudents]),
      ];
      if (studentIds.length > 0) {
        await prisma.enrollment.deleteMany({ where: { studentId: { in: studentIds } } });
        await prisma.student.deleteMany({ where: { id: { in: studentIds } } });
      }
      await prisma.importJob.deleteMany({
        where: { fileName: { startsWith: 'import-test' } },
      });
      const teacherIds = [
        ...new Set([
          ...(await prisma.teacher.findMany({ where: marker, select: { id: true } })).map(
            (teacher) => teacher.id,
          ),
          ...createdTeachers,
        ]),
      ];
      if (teacherIds.length > 0) {
        await prisma.teacher.deleteMany({ where: { id: { in: teacherIds } } });
      }
      const roomIds = [
        ...new Set([
          ...(
            await prisma.room.findMany({
              where: { code: { startsWith: 'ZZ-' } },
              select: { id: true },
            })
          ).map((room) => room.id),
          ...createdRooms,
        ]),
      ];
      if (roomIds.length > 0) {
        await prisma.room.deleteMany({ where: { id: { in: roomIds } } });
      }
      createdStudents.length = 0;
      createdTeachers.length = 0;
      createdRooms.length = 0;
    };

    afterEach(async () => {
      await cleanupWrites();
    });

    afterAll(async () => {
      await cleanupWrites();
    });

    const PROTECTED_ROUTES = [
      { method: 'POST', path: '/students', body: {} },
      { method: 'PATCH', path: '/students/etu-0001', body: { lastName: 'X' } },
      { method: 'POST', path: '/teachers', body: {} },
      { method: 'PATCH', path: '/teachers/ens-0001', body: { lastName: 'X' } },
      { method: 'POST', path: '/rooms', body: {} },
      { method: 'PATCH', path: '/rooms/sal-c101', body: { label: 'X' } },
      { method: 'POST', path: '/imports/students', body: {} },
      { method: 'GET', path: '/imports/imp-0001', body: {} },
    ] as const;

    for (const route of PROTECTED_ROUTES) {
      it(`${route.method} ${route.path} — 401 sans jeton`, async () => {
        const response =
          route.method === 'GET'
            ? await get(route.path)
            : await send(route.method, route.path, undefined, route.body);
        expect(response.status).toBe(401);
        expect(response.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
        expectValid(validateError(response.body));
      });

      it(`${route.method} ${route.path} — 403 pour student, teacher et department-head`, async () => {
        for (const token of [student(), teacher(), departmentHead()]) {
          const response =
            route.method === 'GET'
              ? await get(route.path, token)
              : await send(route.method, route.path, token, route.body);
          expect(response.status).toBe(403);
          expect(response.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
          expectValid(validateError(response.body));
        }
      });
    }

    const studentPayload = (overrides: Record<string, unknown> = {}) => ({
      registrationNumber: '2026-9001',
      lastName: 'Testeur',
      firstName: 'Amina',
      sex: 'F',
      birthDate: '2005-03-15',
      birthPlace: 'Alger',
      institutionalEmail: 'amina.testeur@ecriture.estin.test',
      entryYear: 2026,
      enrollment: {
        academicYearId: 'au-2026-2027',
        cohortId: 'pro-2026-1cs-ia',
        groupId: 'grp-2026-1cs-ia-g1',
        status: 'enrolled',
      },
      ...overrides,
    });

    const teacherPayload = (overrides: Record<string, unknown> = {}) => ({
      staffNumber: 'ENS-9001',
      title: 'M.',
      lastName: 'Prof',
      firstName: 'Karim',
      sex: 'M',
      institutionalEmail: 'karim.prof@ecriture.estin.test',
      departmentId: 'dep-0002',
      grade: 'MCB',
      employmentStatus: 'permanent',
      domains: ['IA', 'Données'],
      ...overrides,
    });

    const roomPayload = (overrides: Record<string, unknown> = {}) => ({
      code: 'ZZ-101',
      label: 'Salle de test ZZ-101',
      building: 'Bloc Z',
      floor: 2,
      type: 'classroom',
      capacity: 30,
      examCapacity: 15,
      equipment: ['projector', 'sound_system'],
      accessible: true,
      ...overrides,
    });

    describe('étudiants', () => {
      it('POST /students crée l’étudiant et son inscription (201, Location, contrat)', async () => {
        const response = await post('/students', admin(), studentPayload()).expect(201);
        expectValid(validateSchema('Student', response.body));
        const id = response.body.id as string;
        expect(id).toMatch(/^etu-[0-9]{4}$/);
        createdStudents.push(id);
        expect(response.headers.location).toBe(`${PREFIX}/students/${id}`);
        expect(response.body).toMatchObject({
          id,
          registrationNumber: '2026-9001',
          lastName: 'Testeur',
          firstName: 'Amina',
          sex: 'F',
          birthDate: '2005-03-15',
          birthPlace: 'Alger',
          institutionalEmail: 'amina.testeur@ecriture.estin.test',
          cohortId: 'pro-2026-1cs-ia',
          groupId: 'grp-2026-1cs-ia-g1',
          level: '1CS',
          departmentId: 'dep-0002',
          academicYearId: 'au-2026-2027',
          entryYear: 2026,
          status: 'enrolled',
        });

        const reread = await get(`/students/${id}`, admin()).expect(200);
        expect(reread.body).toEqual(response.body);

        const stored = await prisma.student.findUnique({
          where: { id },
          include: { enrollments: true },
        });
        expect(stored?.enrollments).toHaveLength(1);
        expect(stored?.enrollments[0]).toMatchObject({
          academicYearId: 'au-2026-2027',
          cohortId: 'pro-2026-1cs-ia',
          groupId: 'grp-2026-1cs-ia-g1',
          status: 'enrolled',
        });

        const list = await get(
          '/students?cohortId=pro-2026-1cs-ia&academicYearId=au-2026-2027&pageSize=100',
          admin(),
        ).expect(200);
        expectValid(validateSchema('StudentPage', list.body));
        expect(list.body.data.map((item: { id: string }) => item.id)).toContain(id);
      });

      it('POST /students : les champs sensibles restent projetés par rôle après écriture', async () => {
        const created = await post('/students', admin(), studentPayload()).expect(201);
        const id = created.body.id as string;
        createdStudents.push(id);

        const asAdmin = await get(`/students/${id}`, admin()).expect(200);
        expect(asAdmin.body).toMatchObject({ birthDate: '2005-03-15', birthPlace: 'Alger' });
        expectValid(validateSchema('Student', asAdmin.body));

        for (const token of [teacher(), departmentHead()]) {
          const response = await get(`/students/${id}`, token).expect(200);
          expect(response.body).not.toHaveProperty('birthDate');
          expect(response.body).not.toHaveProperty('birthPlace');
          expectValid(validateSchema('Student', response.body));
        }
      });

      it('POST /students refuse un matricule déjà utilisé (409 RESOURCE_CONFLICT)', async () => {
        const before = await prisma.student.count();
        const response = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-0001',
            institutionalEmail: 'unique.matricule@ecriture.estin.test',
          }),
        ).expect(409);
        expect(response.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: { resource: 'student', field: 'registrationNumber', value: '2026-0001' },
        });
        expectValid(validateError(response.body));
        expect(await prisma.student.count()).toBe(before);
      });

      it('POST /students refuse un e-mail institutionnel déjà utilisé (409 RESOURCE_CONFLICT)', async () => {
        const before = await prisma.student.count();
        const response = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-9002',
            institutionalEmail: 'idir.boukhalfa@etu.estin.test',
          }),
        ).expect(409);
        expect(response.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: {
            resource: 'student',
            field: 'institutionalEmail',
            value: 'idir.boukhalfa@etu.estin.test',
          },
        });
        expectValid(validateError(response.body));
        expect(await prisma.student.count()).toBe(before);
      });

      it('POST /students accumule les erreurs de champs (422, detail.fields[])', async () => {
        const before = await prisma.student.count();
        const response = await post('/students', admin(), {
          registrationNumber: '2026-1',
          lastName: '   ',
          sex: 'X',
          birthDate: '2005-02-30',
          institutionalEmail: 'pas-un-email',
          entryYear: 1999,
          extra: 'x',
          enrollment: {
            academicYearId: 'au-2026-2027',
            cohortId: 'pro-2026-1cs-ia',
            groupId: 'grp-2026-1cs-ia-g1',
            status: 'inconnu',
          },
        }).expect(422);
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
        expectValid(validateError(response.body));
        expect(Object.fromEntries(fieldMap(response.body))).toMatchObject({
          registrationNumber: 'FORMAT',
          lastName: 'MIN_LENGTH',
          firstName: 'REQUIRED',
          sex: 'NOT_ALLOWED',
          birthDate: 'FORMAT',
          birthPlace: 'REQUIRED',
          institutionalEmail: 'FORMAT',
          entryYear: 'MINIMUM',
          'enrollment.status': 'NOT_ALLOWED',
          extra: 'NOT_ALLOWED',
        });
        expect(await prisma.student.count()).toBe(before);
      });

      it('POST /students refuse une date de naissance future ou antérieure à 1900', async () => {
        const future = await post(
          '/students',
          admin(),
          studentPayload({ birthDate: '2999-01-01' }),
        ).expect(422);
        expectValid(validateError(future.body));
        expect(fieldMap(future.body).get('birthDate')).toBe('MAXIMUM');

        const tooOld = await post(
          '/students',
          admin(),
          studentPayload({ birthDate: '1899-12-31' }),
        ).expect(422);
        expectValid(validateError(tooOld.body));
        expect(fieldMap(tooOld.body).get('birthDate')).toBe('MINIMUM');
      });

      it('POST /students refuse une inscription incohérente (422) sans rien créer', async () => {
        const before = await prisma.student.count();
        const response = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-9005',
            institutionalEmail: 'coherence@ecriture.estin.test',
            enrollment: {
              academicYearId: 'au-2025-2026',
              cohortId: 'pro-2026-1cs-ia',
              groupId: 'grp-2026-1cp-g1',
              status: 'enrolled',
            },
          }),
        ).expect(422);
        expectValid(validateError(response.body));
        const fields = fieldMap(response.body);
        expect(fields.get('enrollment.cohortId')).toBe('NOT_ALLOWED');
        expect(fields.get('enrollment.groupId')).toBe('NOT_ALLOWED');
        expect(fields.has('enrollment.academicYearId')).toBe(false);
        expect(await prisma.student.count()).toBe(before);
        expect(
          await prisma.student.findUnique({ where: { registrationNumber: '2026-9005' } }),
        ).toBeNull();

        const unknown = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-9006',
            institutionalEmail: 'inconnu@ecriture.estin.test',
            enrollment: {
              academicYearId: 'au-9999-9999',
              cohortId: 'pro-9999-1cs-ia',
              groupId: 'grp-9999-1cs-ia-g1',
              status: 'enrolled',
            },
          }),
        ).expect(422);
        expectValid(validateError(unknown.body));
        const unknownFields = fieldMap(unknown.body);
        expect(unknownFields.get('enrollment.academicYearId')).toBe('NOT_ALLOWED');
        expect(unknownFields.get('enrollment.cohortId')).toBe('NOT_ALLOWED');
        expect(unknownFields.get('enrollment.groupId')).toBe('NOT_ALLOWED');
        expect(await prisma.student.count()).toBe(before);
      });

      it('POST /students refuse un matricule incohérent avec entryYear (422)', async () => {
        const response = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2025-9007',
            institutionalEmail: 'matricule@ecriture.estin.test',
            entryYear: 2026,
          }),
        ).expect(422);
        expectValid(validateError(response.body));
        expect(fieldMap(response.body).get('entryYear')).toBe('FORMAT');
      });

      it('POST /students : l’échec de l’inscription annule la création de l’étudiant', async () => {
        const before = await prisma.student.count();
        const original = prisma.$transaction;
        // Provoque une panne au moment d'insérer l'inscription, après l'insertion de l'étudiant
        // dans la même transaction : la base doit annuler les deux écritures.
        (prisma as unknown as { $transaction: unknown }).$transaction = async (
          arg: unknown,
          options?: unknown,
        ) => {
          if (typeof arg !== 'function') {
            throw new Error('transaction interactive attendue');
          }
          const run = original as unknown as (
            fn: (tx: unknown) => Promise<unknown>,
            opts?: unknown,
          ) => Promise<unknown>;
          return run.call(
            prisma,
            async (tx: unknown) => {
              const target = tx as {
                enrollment: { create: (...args: unknown[]) => Promise<unknown> };
              };
              const enrollmentProxy = new Proxy(target.enrollment, {
                get(t, prop, receiver) {
                  if (prop === 'create') {
                    return async () => {
                      throw new Error('Panne simulée sur l’inscription.');
                    };
                  }
                  return Reflect.get(t, prop, receiver) as unknown;
                },
              });
              const proxy = new Proxy(tx as object, {
                get(t, prop, receiver) {
                  if (prop === 'enrollment') {
                    return enrollmentProxy;
                  }
                  const value = Reflect.get(t, prop, receiver) as unknown;
                  return typeof value === 'function'
                    ? (value as (...args: unknown[]) => unknown).bind(t)
                    : value;
                },
              });
              return (arg as (client: unknown) => Promise<unknown>)(proxy);
            },
            options,
          );
        };
        try {
          const response = await post(
            '/students',
            admin(),
            studentPayload({
              registrationNumber: '2026-9008',
              institutionalEmail: 'rollback@ecriture.estin.test',
            }),
          );
          expect(response.status).toBe(500);
          expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR' });
          expectValid(validateError(response.body));
          expect(await prisma.student.count()).toBe(before);
          expect(
            await prisma.student.findUnique({ where: { registrationNumber: '2026-9008' } }),
          ).toBeNull();
          expect(
            await prisma.enrollment.findMany({
              where: { student: { registrationNumber: '2026-9008' } },
            }),
          ).toEqual([]);
        } finally {
          (prisma as unknown as { $transaction: unknown }).$transaction = original;
        }
      });

      it('PATCH /students modifie partiellement la fiche et gère l’inscription annuelle', async () => {
        const created = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-9010',
            institutionalEmail: 'patch.etudiant@ecriture.estin.test',
          }),
        ).expect(201);
        const id = created.body.id as string;
        createdStudents.push(id);

        const updated = await patch(`/students/${id}`, admin(), {
          lastName: 'Modifié',
          enrollment: {
            academicYearId: 'au-2026-2027',
            cohortId: 'pro-2026-1cs-ia',
            groupId: 'grp-2026-1cs-ia-g1',
            status: 'suspended',
          },
        }).expect(200);
        expectValid(validateSchema('Student', updated.body));
        expect(updated.body).toMatchObject({
          id,
          firstName: 'Amina',
          lastName: 'Modifié',
          institutionalEmail: 'patch.etudiant@ecriture.estin.test',
          status: 'suspended',
        });

        // Réenvoyer ses propres valeurs uniques n'entre pas en conflit.
        await patch(`/students/${id}`, admin(), {
          registrationNumber: '2026-9010',
          institutionalEmail: 'patch.etudiant@ecriture.estin.test',
        }).expect(200);

        const historical = await patch(`/students/${id}`, admin(), {
          enrollment: {
            academicYearId: 'au-2025-2026',
            cohortId: 'pro-2025-3cs-ia',
            groupId: 'grp-2025-3cs-ia-g1',
            status: 'enrolled',
          },
        }).expect(200);
        expect(historical.body).toMatchObject({
          academicYearId: 'au-2026-2027',
          status: 'suspended',
        });
        const enrollments = await prisma.enrollment.findMany({ where: { studentId: id } });
        expect(enrollments).toHaveLength(2);
        expect(enrollments.map((e) => e.academicYearId).sort()).toEqual([
          'au-2025-2026',
          'au-2026-2027',
        ]);

        const reread = await get(`/students/${id}`, admin()).expect(200);
        expect(reread.body).toEqual(historical.body);
      });

      it('PATCH /students refuse un identifiant inconnu (404) ou mal formé (422)', async () => {
        const unknown = await patch('/students/etu-9999', admin(), { lastName: 'X' }).expect(404);
        expect(unknown.body).toMatchObject({
          code: 'RESOURCE_NOT_FOUND',
          detail: { id: 'etu-9999' },
        });
        expectValid(validateError(unknown.body));

        const malformed = await patch('/students/etu-83', admin(), { lastName: 'X' }).expect(422);
        expectValid(validateError(malformed.body));
        expect(fieldMap(malformed.body).get('path.studentId')).toBe('FORMAT');
      });

      it('PATCH /students refuse un matricule ou un e-mail déjà utilisé par un autre étudiant (409)', async () => {
        const created = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-9011',
            institutionalEmail: 'conflit.patch@ecriture.estin.test',
          }),
        ).expect(201);
        const id = created.body.id as string;
        createdStudents.push(id);

        const byNumber = await patch(`/students/${id}`, admin(), {
          registrationNumber: '2026-0001',
        }).expect(409);
        expect(byNumber.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: { resource: 'student', field: 'registrationNumber', value: '2026-0001' },
        });
        expectValid(validateError(byNumber.body));

        const byEmail = await patch(`/students/${id}`, admin(), {
          institutionalEmail: 'idir.boukhalfa@etu.estin.test',
        }).expect(409);
        expect(byEmail.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: {
            resource: 'student',
            field: 'institutionalEmail',
            value: 'idir.boukhalfa@etu.estin.test',
          },
        });
        expectValid(validateError(byEmail.body));
      });

      it('PATCH /students refuse un corps vide, un champ inconnu ou incohérent (422)', async () => {
        const created = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-9012',
            institutionalEmail: 'validation.patch@ecriture.estin.test',
          }),
        ).expect(201);
        const id = created.body.id as string;
        createdStudents.push(id);

        const empty = await patch(`/students/${id}`, admin(), {}).expect(422);
        expectValid(validateError(empty.body));
        expect(fieldMap(empty.body).get('body')).toBe('REQUIRED');

        const extra = await patch(`/students/${id}`, admin(), { inconnu: true }).expect(422);
        expectValid(validateError(extra.body));
        expect(fieldMap(extra.body).get('inconnu')).toBe('NOT_ALLOWED');

        const mismatch = await patch(`/students/${id}`, admin(), { entryYear: 2025 }).expect(422);
        expectValid(validateError(mismatch.body));
        expect(fieldMap(mismatch.body).get('entryYear')).toBe('FORMAT');

        const badEnrollment = await patch(`/students/${id}`, admin(), {
          enrollment: {
            academicYearId: 'au-2026-2027',
            cohortId: 'pro-2026-1cs-ia',
            groupId: 'grp-2026-1cp-g1',
            status: 'enrolled',
          },
        }).expect(422);
        expectValid(validateError(badEnrollment.body));
        expect(fieldMap(badEnrollment.body).get('enrollment.groupId')).toBe('NOT_ALLOWED');
      });
    });

    describe('enseignants', () => {
      it('POST /teachers crée un enseignant (201, Location, contrat)', async () => {
        const response = await post('/teachers', admin(), teacherPayload()).expect(201);
        expectValid(validateSchema('Teacher', response.body));
        const id = response.body.id as string;
        expect(id).toMatch(/^ens-[0-9]{4}$/);
        createdTeachers.push(id);
        expect(response.headers.location).toBe(`${PREFIX}/teachers/${id}`);
        expect(response.body).toMatchObject({
          id,
          staffNumber: 'ENS-9001',
          title: 'M.',
          lastName: 'Prof',
          firstName: 'Karim',
          sex: 'M',
          institutionalEmail: 'karim.prof@ecriture.estin.test',
          departmentId: 'dep-0002',
          grade: 'MCB',
          employmentStatus: 'permanent',
          domains: ['IA', 'Données'],
          active: true,
        });

        const stored = await prisma.teacher.findUnique({ where: { id } });
        expect(stored?.title).toBe('M');

        const reread = await get(`/teachers/${id}`, admin()).expect(200);
        expect(reread.body).toEqual(response.body);
      });

      it('POST /teachers accepte active=false à la création', async () => {
        const response = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9002',
            institutionalEmail: 'inactif@ecriture.estin.test',
            active: false,
          }),
        ).expect(201);
        createdTeachers.push(response.body.id as string);
        expectValid(validateSchema('Teacher', response.body));
        expect(response.body.active).toBe(false);
      });

      it('POST /teachers refuse un matricule ou un e-mail déjà utilisé (409)', async () => {
        const byNumber = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-0001',
            institutionalEmail: 'unique.enseignant@ecriture.estin.test',
          }),
        ).expect(409);
        expect(byNumber.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: { resource: 'teacher', field: 'staffNumber', value: 'ENS-0001' },
        });
        expectValid(validateError(byNumber.body));

        const byEmail = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9003',
            institutionalEmail: 'amina.ferhat@estin.test',
          }),
        ).expect(409);
        expect(byEmail.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: {
            resource: 'teacher',
            field: 'institutionalEmail',
            value: 'amina.ferhat@estin.test',
          },
        });
        expectValid(validateError(byEmail.body));
      });

      it('POST /teachers accumule les erreurs de champs (422, detail.fields[])', async () => {
        const before = await prisma.teacher.count();
        const response = await post('/teachers', admin(), {
          staffNumber: 'ENS-12',
          title: 'X',
          lastName: '   ',
          sex: 'Z',
          institutionalEmail: 'pas-un-email',
          departmentId: 'dep-2',
          grade: 'ZZ',
          employmentStatus: 'stagiaire',
          domains: 'IA',
        }).expect(422);
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
        expectValid(validateError(response.body));
        expect(Object.fromEntries(fieldMap(response.body))).toMatchObject({
          staffNumber: 'FORMAT',
          title: 'NOT_ALLOWED',
          lastName: 'MIN_LENGTH',
          firstName: 'REQUIRED',
          sex: 'NOT_ALLOWED',
          institutionalEmail: 'FORMAT',
          departmentId: 'FORMAT',
          grade: 'NOT_ALLOWED',
          employmentStatus: 'NOT_ALLOWED',
          domains: 'TYPE',
        });
        expect(await prisma.teacher.count()).toBe(before);
      });

      it('POST /teachers refuse un département inconnu et des domaines invalides (422)', async () => {
        const unknown = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9004',
            institutionalEmail: 'departement@ecriture.estin.test',
            departmentId: 'dep-9999',
          }),
        ).expect(422);
        expectValid(validateError(unknown.body));
        expect(fieldMap(unknown.body).get('departmentId')).toBe('NOT_ALLOWED');

        const duplicates = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9005',
            institutionalEmail: 'domaines@ecriture.estin.test',
            domains: ['IA', 'IA'],
          }),
        ).expect(422);
        expectValid(validateError(duplicates.body));
        expect(fieldMap(duplicates.body).get('domains')).toBe('NOT_ALLOWED');

        const blank = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9006',
            institutionalEmail: 'domaine.vide@ecriture.estin.test',
            domains: [''],
          }),
        ).expect(422);
        expectValid(validateError(blank.body));
        expect(fieldMap(blank.body).get('domains[0]')).toBe('MIN_LENGTH');
      });

      it('PATCH /teachers modifie partiellement un enseignant', async () => {
        const created = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9010',
            institutionalEmail: 'patch.enseignant@ecriture.estin.test',
          }),
        ).expect(201);
        const id = created.body.id as string;
        createdTeachers.push(id);

        const updated = await patch(`/teachers/${id}`, admin(), {
          title: 'Pr',
          grade: 'MCA',
          domains: ['Cybersécurité'],
          active: false,
        }).expect(200);
        expectValid(validateSchema('Teacher', updated.body));
        expect(updated.body).toMatchObject({
          id,
          title: 'Pr',
          grade: 'MCA',
          domains: ['Cybersécurité'],
          active: false,
          lastName: 'Prof',
          institutionalEmail: 'patch.enseignant@ecriture.estin.test',
        });

        const stored = await prisma.teacher.findUnique({ where: { id } });
        expect(stored?.title).toBe('Pr');

        const reread = await get(`/teachers/${id}`, admin()).expect(200);
        expect(reread.body).toEqual(updated.body);
      });

      it('PATCH /teachers refuse un identifiant inconnu (404) ou mal formé (422)', async () => {
        const unknown = await patch('/teachers/ens-9999', admin(), { lastName: 'X' }).expect(404);
        expect(unknown.body).toMatchObject({
          code: 'RESOURCE_NOT_FOUND',
          detail: { id: 'ens-9999' },
        });
        expectValid(validateError(unknown.body));

        const malformed = await patch('/teachers/ens-83', admin(), { lastName: 'X' }).expect(422);
        expectValid(validateError(malformed.body));
        expect(fieldMap(malformed.body).get('path.teacherId')).toBe('FORMAT');
      });

      it('PATCH /teachers refuse un matricule ou un e-mail déjà utilisé (409)', async () => {
        const created = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9011',
            institutionalEmail: 'conflit.enseignant@ecriture.estin.test',
          }),
        ).expect(201);
        const id = created.body.id as string;
        createdTeachers.push(id);

        const byNumber = await patch(`/teachers/${id}`, admin(), {
          staffNumber: 'ENS-0001',
        }).expect(409);
        expect(byNumber.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: { resource: 'teacher', field: 'staffNumber', value: 'ENS-0001' },
        });
        expectValid(validateError(byNumber.body));

        const byEmail = await patch(`/teachers/${id}`, admin(), {
          institutionalEmail: 'amina.ferhat@estin.test',
        }).expect(409);
        expect(byEmail.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: { resource: 'teacher', field: 'institutionalEmail' },
        });
        expectValid(validateError(byEmail.body));
      });

      it('PATCH /teachers refuse un corps vide, un champ inconnu ou un département inconnu (422)', async () => {
        const created = await post(
          '/teachers',
          admin(),
          teacherPayload({
            staffNumber: 'ENS-9012',
            institutionalEmail: 'validation.enseignant@ecriture.estin.test',
          }),
        ).expect(201);
        const id = created.body.id as string;
        createdTeachers.push(id);

        const empty = await patch(`/teachers/${id}`, admin(), {}).expect(422);
        expectValid(validateError(empty.body));
        expect(fieldMap(empty.body).get('body')).toBe('REQUIRED');

        const extra = await patch(`/teachers/${id}`, admin(), { inconnu: true }).expect(422);
        expectValid(validateError(extra.body));
        expect(fieldMap(extra.body).get('inconnu')).toBe('NOT_ALLOWED');

        const department = await patch(`/teachers/${id}`, admin(), {
          departmentId: 'dep-9999',
        }).expect(422);
        expectValid(validateError(department.body));
        expect(fieldMap(department.body).get('departmentId')).toBe('NOT_ALLOWED');
      });
    });

    describe('salles', () => {
      it('POST /rooms crée une salle (201, Location, contrat)', async () => {
        const response = await post('/rooms', admin(), roomPayload()).expect(201);
        expectValid(validateSchema('Room', response.body));
        const id = response.body.id as string;
        expect(id).toBe('sal-zz-101');
        createdRooms.push(id);
        expect(response.headers.location).toBe(`${PREFIX}/rooms/${id}`);
        expect(response.body).toMatchObject({
          id,
          code: 'ZZ-101',
          label: 'Salle de test ZZ-101',
          building: 'Bloc Z',
          floor: 2,
          type: 'classroom',
          capacity: 30,
          examCapacity: 15,
          equipment: ['projector', 'sound_system'],
          accessible: true,
          active: true,
        });

        const reread = await get(`/rooms/${id}`, admin()).expect(200);
        expect(reread.body).toEqual(response.body);
      });

      it('POST /rooms refuse un code de salle déjà utilisé (409 RESOURCE_CONFLICT)', async () => {
        const before = await prisma.room.count();
        const response = await post('/rooms', admin(), roomPayload({ code: 'C101' })).expect(409);
        expect(response.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: { resource: 'room', field: 'code', value: 'C101' },
        });
        expectValid(validateError(response.body));
        expect(await prisma.room.count()).toBe(before);
      });

      it('POST /rooms accumule les erreurs de champs (422, detail.fields[])', async () => {
        const before = await prisma.room.count();
        const response = await post('/rooms', admin(), {
          code: 'zz-101',
          floor: 100,
          type: 'cave',
          capacity: 0,
          examCapacity: 5,
          equipment: ['projector', 'inconnu'],
          accessible: 'oui',
        }).expect(422);
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
        expectValid(validateError(response.body));
        expect(Object.fromEntries(fieldMap(response.body))).toMatchObject({
          code: 'FORMAT',
          label: 'REQUIRED',
          building: 'REQUIRED',
          floor: 'MAXIMUM',
          type: 'NOT_ALLOWED',
          capacity: 'MINIMUM',
          'equipment[1]': 'NOT_ALLOWED',
          accessible: 'TYPE',
        });
        expect(await prisma.room.count()).toBe(before);
      });

      it('POST /rooms refuse une capacité d’examen supérieure à la capacité ou des équipements en double (422)', async () => {
        const tooMany = await post(
          '/rooms',
          admin(),
          roomPayload({ code: 'ZZ-102', capacity: 30, examCapacity: 40 }),
        ).expect(422);
        expectValid(validateError(tooMany.body));
        expect(fieldMap(tooMany.body).get('examCapacity')).toBe('MAXIMUM');

        const duplicates = await post(
          '/rooms',
          admin(),
          roomPayload({ code: 'ZZ-103', equipment: ['projector', 'projector'] }),
        ).expect(422);
        expectValid(validateError(duplicates.body));
        expect(fieldMap(duplicates.body).get('equipment')).toBe('NOT_ALLOWED');
      });

      it('PATCH /rooms modifie partiellement la salle sans changer son identifiant', async () => {
        const created = await post(
          '/rooms',
          admin(),
          roomPayload({ code: 'ZZ-201', label: 'Salle à renommer' }),
        ).expect(201);
        const id = created.body.id as string;
        expect(id).toBe('sal-zz-201');
        createdRooms.push(id);

        const updated = await patch(`/rooms/${id}`, admin(), {
          code: 'ZZ-202',
          label: 'Salle renommée',
          capacity: 40,
          examCapacity: 20,
          active: false,
        }).expect(200);
        expectValid(validateSchema('Room', updated.body));
        expect(updated.body).toMatchObject({
          id,
          code: 'ZZ-202',
          label: 'Salle renommée',
          building: 'Bloc Z',
          capacity: 40,
          examCapacity: 20,
          active: false,
        });

        const stored = await prisma.room.findUnique({ where: { id } });
        expect(stored?.code).toBe('ZZ-202');

        const reread = await get(`/rooms/${id}`, admin()).expect(200);
        expect(reread.body).toEqual(updated.body);
      });

      it('PATCH /rooms contrôle capacité et capacité d’examen avec les valeurs existantes (422)', async () => {
        const created = await post(
          '/rooms',
          admin(),
          roomPayload({ code: 'ZZ-301', capacity: 30, examCapacity: 15 }),
        ).expect(201);
        const id = created.body.id as string;
        createdRooms.push(id);

        const tooSmall = await patch(`/rooms/${id}`, admin(), { capacity: 10 }).expect(422);
        expectValid(validateError(tooSmall.body));
        expect(fieldMap(tooSmall.body).get('examCapacity')).toBe('MAXIMUM');

        const examTooHigh = await patch(`/rooms/${id}`, admin(), { examCapacity: 50 }).expect(422);
        expectValid(validateError(examTooHigh.body));
        expect(fieldMap(examTooHigh.body).get('examCapacity')).toBe('MAXIMUM');

        const reread = await get(`/rooms/${id}`, admin()).expect(200);
        expect(reread.body).toMatchObject({ capacity: 30, examCapacity: 15 });
      });

      it('PATCH /rooms refuse un identifiant inconnu (404) ou mal formé (422)', async () => {
        const unknown = await patch('/rooms/sal-zzzz', admin(), { label: 'X' }).expect(404);
        expect(unknown.body).toMatchObject({
          code: 'RESOURCE_NOT_FOUND',
          detail: { id: 'sal-zzzz' },
        });
        expectValid(validateError(unknown.body));

        const malformed = await patch('/rooms/sal-x', admin(), { label: 'X' }).expect(422);
        expectValid(validateError(malformed.body));
        expect(fieldMap(malformed.body).get('path.roomId')).toBe('FORMAT');
      });

      it('PATCH /rooms refuse un code déjà utilisé (409)', async () => {
        const created = await post('/rooms', admin(), roomPayload({ code: 'ZZ-401' })).expect(201);
        const id = created.body.id as string;
        createdRooms.push(id);

        const response = await patch(`/rooms/${id}`, admin(), { code: 'C101' }).expect(409);
        expect(response.body).toMatchObject({
          code: 'RESOURCE_CONFLICT',
          detail: { resource: 'room', field: 'code', value: 'C101' },
        });
        expectValid(validateError(response.body));
      });

      it('PATCH /rooms refuse un corps vide, un champ inconnu ou un code mal formé (422)', async () => {
        const created = await post('/rooms', admin(), roomPayload({ code: 'ZZ-501' })).expect(201);
        const id = created.body.id as string;
        createdRooms.push(id);

        const empty = await patch(`/rooms/${id}`, admin(), {}).expect(422);
        expectValid(validateError(empty.body));
        expect(fieldMap(empty.body).get('body')).toBe('REQUIRED');

        const extra = await patch(`/rooms/${id}`, admin(), { inconnu: true }).expect(422);
        expectValid(validateError(extra.body));
        expect(fieldMap(extra.body).get('inconnu')).toBe('NOT_ALLOWED');

        const badCode = await patch(`/rooms/${id}`, admin(), { code: 'minuscule' }).expect(422);
        expectValid(validateError(badCode.body));
        expect(fieldMap(badCode.body).get('code')).toBe('FORMAT');
      });
    });

    describe('imports CSV', () => {
      const validCsv = readFileSync(
        new URL('../test/fixtures/import/students-valid-10.csv', import.meta.url),
        'utf8',
      );
      const errorsCsv = readFileSync(
        new URL('../test/fixtures/import/students-errors.csv', import.meta.url),
        'utf8',
      );
      const perfCsv = readFileSync(
        new URL('../test/fixtures/import/students-1000.csv', import.meta.url),
        'utf8',
      );

      const importCsv = (csv: string, query = '') =>
        request(server())
          .post(`${PREFIX}/imports/students${query}`)
          .set('Authorization', admin())
          .set('Content-Type', 'text/csv; charset=utf-8')
          .send(csv);

      it('POST /imports/students est un dry-run par défaut et n’écrit rien', async () => {
        const before = await prisma.student.count();
        const response = await importCsv(validCsv, '?fileName=import-test-valid.csv').expect(200);
        expectValid(validateSchema('ImportReportEnvelope', response.body));
        const report = response.body.data;

        expect(report).toMatchObject({
          fileName: 'import-test-valid.csv',
          dryRun: true,
          mode: 'partial',
          status: 'completed',
          totalRows: 10,
          createdRows: 10,
          updatedRows: 0,
          skippedRows: 0,
          errorCount: 0,
          errors: [],
        });
        expect(report.id).toMatch(/^imp-[0-9]{4}$/);
        expect(await prisma.student.count()).toBe(before);
      });

      it('POST /imports/students applique les lignes valides et ignore les autres (partial)', async () => {
        const before = await prisma.student.count();
        const response = await importCsv(
          errorsCsv,
          '?dryRun=false&mode=partial&fileName=import-test-errors.csv',
        ).expect(200);
        expectValid(validateSchema('ImportReportEnvelope', response.body));
        const report = response.body.data;

        expect(report).toMatchObject({
          dryRun: false,
          mode: 'partial',
          status: 'completed',
          totalRows: 7,
          createdRows: 1,
          updatedRows: 0,
          skippedRows: 6,
          errorCount: 7,
        });
        const codes = new Set(report.errors.map((error: { code: string }) => error.code));
        expect(codes).toContain('FORMAT');
        expect(codes).toContain('COHORT_NOT_FOUND');
        expect(codes).toContain('GROUP_NOT_FOUND');
        expect(codes).toContain('GROUP_COHORT_MISMATCH');
        expect(codes).toContain('NOT_ALLOWED');
        expect(codes).toContain('DUPLICATE_IN_FILE');
        expect(await prisma.student.count()).toBe(before + 1);
        expect(
          await prisma.student.findUnique({ where: { registrationNumber: '2026-9201' } }),
        ).not.toBeNull();
      });

      it('POST /imports/students en mode atomic n’applique rien si une ligne est invalide', async () => {
        const before = await prisma.student.count();
        const response = await importCsv(
          errorsCsv,
          '?dryRun=false&mode=atomic&fileName=import-test-atomic.csv',
        ).expect(200);
        expectValid(validateSchema('ImportReportEnvelope', response.body));
        const report = response.body.data;

        expect(report).toMatchObject({
          mode: 'atomic',
          status: 'failed',
          createdRows: 0,
          updatedRows: 0,
          errorCount: 7,
        });
        expect(await prisma.student.count()).toBe(before);
      });

      it('rejouer le même fichier met à jour sans créer de doublon', async () => {
        const before = await prisma.student.count();
        const first = await importCsv(
          validCsv,
          '?dryRun=false&fileName=import-test-idempotent.csv',
        ).expect(200);
        expect(first.body.data).toMatchObject({ createdRows: 10, updatedRows: 0 });

        const second = await importCsv(
          validCsv,
          '?dryRun=false&fileName=import-test-idempotent.csv',
        ).expect(200);
        expect(second.body.data).toMatchObject({ createdRows: 0, updatedRows: 10 });
        expect(await prisma.student.count()).toBe(before + 10);
      });

      it('GET /imports/{importId} relit le rapport enregistré', async () => {
        const created = await importCsv(
          validCsv,
          '?fileName=import-test-get.csv',
        ).expect(200);
        expectValid(validateSchema('ImportReportEnvelope', created.body));
        const id = created.body.data.id as string;

        const response = await get(`/imports/${id}`, admin()).expect(200);
        expectValid(validateSchema('ImportReportEnvelope', response.body));
        expect(response.body.data).toEqual(created.body.data);
      });

      it('POST /imports/students refuse un fichier vide (422)', async () => {
        const response = await importCsv('', '?fileName=import-test-empty.csv').expect(422);
        expectValid(validateError(response.body));
        expect(fieldMap(response.body).get('file')).toBe('REQUIRED');
      });

      it('POST /imports/students refuse un en-tête obligatoire manquant (422)', async () => {
        const response = await importCsv(
          'registrationNumber;lastName\n2026-9301;Test\n',
          '?fileName=import-test-header.csv',
        ).expect(422);
        expectValid(validateError(response.body));
        expect([...fieldMap(response.body).values()]).toContain('REQUIRED');
      });

      it('distingue un fichier CSV illisible (422) d’une ligne mal formée (200)', async () => {
        const header =
          'registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status';
        const invalidFile = await importCsv(
          `${header}\n2026-9301;Test;Ligne;F;2004-01-01;Alger;ligne@import.estin.test;2026;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled;"ouverte`,
          '?fileName=import-test-csv-invalid.csv',
        ).expect(422);
        expectValid(validateError(invalidFile.body));
        expect(fieldMap(invalidFile.body).get('file')).toBe('FORMAT');

        const badRow = await importCsv(
          `${header}\n2026-9401;Test;Ligne;F;2004-01-01;Alger;ligne9401@import.estin.test;2026;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1`,
          '?fileName=import-test-row-shape.csv',
        ).expect(200);
        expectValid(validateSchema('ImportReportEnvelope', badRow.body));
        expect(badRow.body.data).toMatchObject({
          totalRows: 1,
          createdRows: 0,
          skippedRows: 1,
        });
        expect(
          badRow.body.data.errors.map((error: { code: string }) => error.code),
        ).toContain('INCOMPLETE_ROW');
      });

      it('POST /imports/students refuse un corps qui n’est pas text/csv (422)', async () => {
        const response = await post('/imports/students', admin(), {}).expect(422);
        expectValid(validateError(response.body));
        expect(fieldMap(response.body).get('contentType')).toBe('NOT_ALLOWED');
      });

      it('POST /imports/students refuse plus de 5 000 lignes (422)', async () => {
        const lines = [
          'registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status',
        ];
        for (let index = 1; index <= 5001; index += 1) {
          const number = String(6000 + index);
          lines.push(
            `2026-${number};Test;Ligne${number};F;2004-01-01;Alger;ligne${number}@import.estin.test;2026;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled`,
          );
        }
        const response = await importCsv(lines.join('\n'), '?fileName=import-test-limit.csv').expect(
          422,
        );
        expectValid(validateError(response.body));
        expect(fieldMap(response.body).get('file')).toBe('MAX_LENGTH');
      });

      it('GET /imports/imp-9999 renvoie 404', async () => {
        const response = await get('/imports/imp-9999', admin()).expect(404);
        expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
        expectValid(validateError(response.body));
      });

      it(
        'importe 1 000 lignes en moins de 10 s',
        async () => {
          const started = performance.now();
          const response = await importCsv(
            perfCsv,
            '?dryRun=false&fileName=import-test-perf.csv',
          ).expect(200);
          const elapsed = performance.now() - started;

          expectValid(validateSchema('ImportReportEnvelope', response.body));
          expect(response.body.data).toMatchObject({
            totalRows: 1000,
            createdRows: 1000,
            updatedRows: 0,
            skippedRows: 0,
          });
          expect(elapsed).toBeLessThan(10_000);
        },
        30_000,
      );
    });

    describe('conformité des rôles (rappel)', () => {
      it('administration seule écrit ; teacher, student et department-head restent lecteurs', async () => {
        const created = await post(
          '/students',
          admin(),
          studentPayload({
            registrationNumber: '2026-9020',
            institutionalEmail: 'roles@ecriture.estin.test',
          }),
        ).expect(201);
        createdStudents.push(created.body.id as string);
        const id = created.body.id as string;
        for (const token of [admin(), teacher(), departmentHead()]) {
          const response = await get(`/students/${id}`, token).expect(200);
          expectValid(validateSchema('Student', response.body));
        }
        const forbiddenResponse = await get(`/students/${id}`, student()).expect(403);
        expect(forbiddenResponse.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
        expectValid(validateError(forbiddenResponse.body));
      });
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
