import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { p1DepartmentId } from '../testing/p1-test-accounts.js';
import { SubjectsService } from './subjects.service.js';

/**
 * Accès aux routes des sujets (sans base : le service est remplacé par un bouchon).
 * Pour chaque route du contrat : sans jeton → 401, rôle absent de `x-roles` → 403, rôle autorisé →
 * statut du contrat ; et validation des paramètres, de la requête et des corps (422 VALIDATION_FAILED).
 */

const SUMMARY = {
  ref: 'PFE-2027-001',
  title: 'Détection de fraudes',
  domain: 'Intelligence artificielle',
  status: 'validated',
  supervisor: { id: 'ens-0010', firstName: 'Meriem', lastName: 'Lounis' },
  capacity: 2,
  placesLeft: 2,
  applicationCount: 0,
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const SUBJECT = {
  ...SUMMARY,
  description: 'Description',
  problemStatement: 'Problématique',
  expectedResults: ['Un prototype'],
  technologies: ['Python'],
  skills: 'Python',
  conditions: null,
  changeRequest: null,
  rejectionReason: null,
};

const PAGE = {
  data: [SUMMARY],
  pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
};

const SUBJECT_INPUT = {
  title: 'Détection de fraudes',
  domain: 'Intelligence artificielle',
  description: 'Description',
  problemStatement: 'Problématique',
  expectedResults: ['Un prototype'],
  technologies: ['Python'],
  skills: 'Python',
  conditions: null,
  capacity: 2,
  submit: false,
};

const CHANGE_REQUEST = { remark: 'Précisez le volume de données.', dueDate: '2027-01-10' };
const REJECTION = { reason: 'Le matériel nécessaire est indisponible.' };

const service = {
  listForReview: vi.fn(async () => PAGE),
  create: vi.fn(async () => SUBJECT),
  listCatalog: vi.fn(async () => PAGE),
  listCatalogDomains: vi.fn(async () => ({ data: ['Intelligence artificielle'] })),
  listMine: vi.fn(async () => ({ data: [SUMMARY] })),
  get: vi.fn(async () => SUBJECT),
  update: vi.fn(async () => SUBJECT),
  remove: vi.fn(async () => undefined),
  listChecks: vi.fn(async () => ({ data: [{ code: 'TEACHER_QUOTA', ok: true, message: 'ok' }] })),
  history: vi.fn(async () => ({ data: [] })),
  eligibility: vi.fn(async () => ({ eligible: true, reasons: [] })),
  submit: vi.fn(async () => SUBJECT),
  startReview: vi.fn(async () => SUBJECT),
  validate: vi.fn(async () => SUBJECT),
  requestChanges: vi.fn(async () => SUBJECT),
  reject: vi.fn(async () => SUBJECT),
  close: vi.fn(async () => undefined),
};

/** Comptes de test de P1 : un par profil, et un compte sans rôle. */
const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  /** Enseignant et chef de département (deux rôles). */
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;

const ALL = [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.administration];
const TEACHERS = [ACCOUNTS.teacher, ACCOUNTS.departmentHead];
const API = '/api/v1/pfe/subjects';
const REF = 'PFE-2027-001';

describe('API /api/v1/pfe/subjects (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: SubjectsService, useValue: service }],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  type Method = 'get' | 'post' | 'patch' | 'delete';
  const call = (method: Method, path: string, personId?: string, body?: object) => {
    let req = request(app.getHttpServer())[method](`${API}${path}`);
    if (personId) req = req.set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };

  const without = (...ids: string[]) => [...ALL, ACCOUNTS.noRole].filter((id) => !ids.includes(id));

  const routes: {
    name: string;
    method: Method;
    path: string;
    body?: object;
    allowed: string[];
    status: number;
  }[] = [
    {
      name: 'GET /subjects (listSubjectsForReview)',
      method: 'get',
      path: '',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /subjects (createSubject)',
      method: 'post',
      path: '',
      body: SUBJECT_INPUT,
      allowed: TEACHERS,
      status: 201,
    },
    {
      name: 'GET /subjects/catalog (listCatalogSubjects)',
      method: 'get',
      path: '/catalog',
      allowed: ALL,
      status: 200,
    },
    {
      name: 'GET /subjects/catalog/domains (listCatalogDomains)',
      method: 'get',
      path: '/catalog/domains',
      allowed: ALL,
      status: 200,
    },
    {
      name: 'GET /subjects/mine (listMySubjects)',
      method: 'get',
      path: '/mine',
      allowed: TEACHERS,
      status: 200,
    },
    {
      name: 'GET /subjects/{ref} (getSubject)',
      method: 'get',
      path: `/${REF}`,
      allowed: ALL,
      status: 200,
    },
    {
      name: 'PATCH /subjects/{ref} (updateSubject)',
      method: 'patch',
      path: `/${REF}`,
      body: SUBJECT_INPUT,
      allowed: TEACHERS,
      status: 200,
    },
    {
      name: 'DELETE /subjects/{ref} (deleteSubject)',
      method: 'delete',
      path: `/${REF}`,
      allowed: TEACHERS,
      status: 204,
    },
    {
      name: 'GET /subjects/{ref}/checks (listSubjectChecks)',
      method: 'get',
      path: `/${REF}/checks`,
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'GET /subjects/{ref}/history (listSubjectHistory)',
      method: 'get',
      path: `/${REF}/history`,
      allowed: [...TEACHERS, ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'GET /subjects/{ref}/eligibility (getSubjectEligibility)',
      method: 'get',
      path: `/${REF}/eligibility`,
      allowed: [ACCOUNTS.student],
      status: 200,
    },
    {
      name: 'POST /subjects/{ref}/submission (submitSubject)',
      method: 'post',
      path: `/${REF}/submission`,
      allowed: TEACHERS,
      status: 200,
    },
    {
      name: 'POST /subjects/{ref}/review (startSubjectReview)',
      method: 'post',
      path: `/${REF}/review`,
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /subjects/{ref}/validation (validateSubject)',
      method: 'post',
      path: `/${REF}/validation`,
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /subjects/{ref}/change-request (requestSubjectChanges)',
      method: 'post',
      path: `/${REF}/change-request`,
      body: CHANGE_REQUEST,
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /subjects/{ref}/rejection (rejectSubject)',
      method: 'post',
      path: `/${REF}/rejection`,
      body: REJECTION,
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /subjects/{ref}/closure (closeSubject)',
      method: 'post',
      path: `/${REF}/closure`,
      allowed: [...TEACHERS, ACCOUNTS.administration],
      status: 204,
    },
  ];

  describe.each(routes)('$name', ({ method, path, body, allowed, status }) => {
    it('sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const res = await call(method, path, undefined, body);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
    });

    it.each(without(...allowed))(
      '%s (rôle absent de x-roles) → 403 AUTH_FORBIDDEN',
      async (personId) => {
        const res = await call(method, path, personId, body);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('AUTH_FORBIDDEN');
      },
    );

    it.each(allowed)(`%s → ${status}`, async (personId) => {
      const res = await call(method, path, personId, body);
      expect(res.status).toBe(status);
    });
  });

  describe('paramètres et corps transmis au service', () => {
    const actor = (personId: string) => expect.objectContaining({ personId });

    it('les chemins fixes (catalog, catalog/domains, mine) ne sont pas pris pour une cote', async () => {
      await call('get', '/catalog', ACCOUNTS.student).expect(200);
      await call('get', '/catalog/domains', ACCOUNTS.student).expect(200);
      await call('get', '/mine', ACCOUNTS.teacher).expect(200);
      expect(service.listCatalog).toHaveBeenCalledTimes(1);
      expect(service.listCatalogDomains).toHaveBeenCalledTimes(1);
      expect(service.listMine).toHaveBeenCalledTimes(1);
      expect(service.get).not.toHaveBeenCalled();
    });

    it("GET /subjects : l'onglet et la page, valeurs par défaut comprises", async () => {
      await call('get', '', ACCOUNTS.administration).expect(200);
      await call('get', '?tab=validated&page=2&pageSize=10', ACCOUNTS.administration).expect(200);
      expect(service.listForReview.mock.calls).toEqual([
        [{ tab: 'to-review', page: 1, pageSize: 25 }],
        [{ tab: 'validated', page: 2, pageSize: 10 }],
      ]);
    });

    it("GET /subjects/catalog : l'acteur et les filtres", async () => {
      const res = await call(
        'get',
        '/catalog?q=%20d%C3%A9tection%20&domain=IA&availability=open&page=3',
        ACCOUNTS.student,
      ).expect(200);
      expect(res.body).toEqual(PAGE);
      expect(service.listCatalog).toHaveBeenCalledWith(
        { personId: 'etu-0083', roles: ['student'], departmentId: p1DepartmentId('etu-0083') },
        { q: 'détection', domain: 'IA', availability: 'open', page: 3, pageSize: 25 },
      );
    });

    it("un chef de département est transmis avec ses deux rôles (l'union des droits)", async () => {
      await call('get', '/mine', ACCOUNTS.departmentHead).expect(200);
      expect(service.listMine).toHaveBeenCalledWith({
        personId: 'ens-0009',
        roles: ['teacher', 'department-head'],
        departmentId: p1DepartmentId('ens-0009'),
      });
    });

    it('POST /subjects : le corps validé (textes nettoyés) ; PATCH : la cote et le corps', async () => {
      await call('post', '', ACCOUNTS.teacher, {
        title: '  Détection de fraudes  ',
        technologies: [' Python ', ''],
      }).expect(201);
      expect(service.create).toHaveBeenCalledWith(actor('ens-0010'), {
        title: 'Détection de fraudes',
        technologies: ['Python'],
      });

      await call('patch', `/${REF}`, ACCOUNTS.departmentHead, SUBJECT_INPUT).expect(200);
      expect(service.update).toHaveBeenCalledWith(actor('ens-0009'), REF, SUBJECT_INPUT);
    });

    it('les décisions reçoivent la cote et, le cas échéant, le corps validé', async () => {
      await call('post', `/${REF}/change-request`, ACCOUNTS.administration, CHANGE_REQUEST).expect(
        200,
      );
      expect(service.requestChanges).toHaveBeenCalledWith(actor('adm-0001'), REF, CHANGE_REQUEST);
      await call('post', `/${REF}/rejection`, ACCOUNTS.administration, REJECTION).expect(200);
      expect(service.reject).toHaveBeenCalledWith(actor('adm-0001'), REF, REJECTION);
      await call('post', `/${REF}/validation`, ACCOUNTS.administration).expect(200);
      expect(service.validate).toHaveBeenCalledWith(actor('adm-0001'), REF);
      await call('post', `/${REF}/closure`, ACCOUNTS.teacher).expect(204);
      expect(service.close).toHaveBeenCalledWith(actor('ens-0010'), REF);
    });
  });

  describe('validation → 422 VALIDATION_FAILED (le service n’est pas appelé)', () => {
    const expectFields = (res: request.Response, fields: object[]) => {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual(fields);
    };

    it('cote de plus de 30 caractères → 422 sur path.ref', async () => {
      const res = await call('get', `/${'X'.repeat(31)}`, ACCOUNTS.student);
      expectFields(res, [{ path: 'path.ref', rule: 'MAX_LENGTH', message: expect.any(String) }]);
      expect(service.get).not.toHaveBeenCalled();
    });

    it('GET /subjects : onglet inconnu, page et taille hors bornes', async () => {
      const res = await call('get', '?tab=all&page=0&pageSize=101', ACCOUNTS.administration);
      expectFields(res, [
        { path: 'query.tab', rule: 'NOT_ALLOWED', message: "Cet onglet n'existe pas." },
        { path: 'query.page', rule: 'MINIMUM', message: 'La page commence à 1.' },
        {
          path: 'query.pageSize',
          rule: 'MAXIMUM',
          message: 'Le nombre de sujets par page va de 1 à 100.',
        },
      ]);
      expect(service.listForReview).not.toHaveBeenCalled();
    });

    it('GET /subjects/catalog : recherche, domaine et disponibilité', async () => {
      const res = await call(
        'get',
        `/catalog?q=${'a'.repeat(101)}&domain=${'b'.repeat(81)}&availability=all&page=x`,
        ACCOUNTS.student,
      );
      expectFields(res, [
        {
          path: 'query.q',
          rule: 'MAX_LENGTH',
          message: 'La recherche fait 100 caractères au maximum.',
        },
        {
          path: 'query.domain',
          rule: 'MAX_LENGTH',
          message: 'Le domaine fait 80 caractères au maximum.',
        },
        {
          path: 'query.availability',
          rule: 'NOT_ALLOWED',
          message: 'Disponibilité possible : open.',
        },
        { path: 'query.page', rule: 'TYPE', message: 'La page commence à 1.' },
      ]);
      expect(service.listCatalog).not.toHaveBeenCalled();
    });

    it('POST /subjects : chaque champ fautif est signalé, en français', async () => {
      const res = await call('post', '', ACCOUNTS.teacher, {
        title: 'T'.repeat(121),
        domain: 12,
        description: 'D'.repeat(4001),
        problemStatement: 'P'.repeat(2001),
        expectedResults: Array.from({ length: 11 }, (_, i) => `Résultat ${i}`),
        technologies: ['T'.repeat(41)],
        skills: 'S'.repeat(1001),
        conditions: 'C'.repeat(1001),
        capacity: 0,
        submit: 'oui',
        supervisorName: 'Nom',
      });
      expectFields(res, [
        { path: 'title', rule: 'MAX_LENGTH', message: 'Le titre fait 120 caractères au maximum.' },
        { path: 'domain', rule: 'TYPE', message: 'Choisissez le domaine.' },
        {
          path: 'description',
          rule: 'MAX_LENGTH',
          message: 'La description fait 4 000 caractères au maximum.',
        },
        {
          path: 'problemStatement',
          rule: 'MAX_LENGTH',
          message: 'La problématique fait 2 000 caractères au maximum.',
        },
        {
          path: 'expectedResults',
          rule: 'MAX_ITEMS',
          message: 'Dix résultats attendus au maximum.',
        },
        {
          path: 'technologies',
          rule: 'MAX_LENGTH',
          message: 'Chaque technologie fait 40 caractères au maximum.',
        },
        {
          path: 'skills',
          rule: 'MAX_LENGTH',
          message: 'Les compétences font 1 000 caractères au maximum.',
        },
        {
          path: 'conditions',
          rule: 'MAX_LENGTH',
          message: 'Les conditions font 1 000 caractères au maximum.',
        },
        { path: 'capacity', rule: 'MINIMUM', message: "Choisissez le nombre d'étudiants." },
        {
          path: 'submit',
          rule: 'TYPE',
          message: 'Indiquez si le sujet est transmis à la scolarité.',
        },
        {
          path: 'supervisorName',
          rule: 'NOT_ALLOWED',
          message: "Le champ supervisorName n'est pas accepté.",
        },
      ]);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('PATCH /subjects/{ref} : listes mal formées', async () => {
      const res = await call('patch', `/${REF}`, ACCOUNTS.teacher, {
        expectedResults: 'Un prototype',
        technologies: ['Python', 3],
      });
      expectFields(res, [
        {
          path: 'expectedResults',
          rule: 'TYPE',
          message: 'Saisissez un résultat attendu par ligne.',
        },
        { path: 'technologies', rule: 'TYPE', message: 'Chaque technologie est un texte.' },
      ]);
      expect(service.update).not.toHaveBeenCalled();
    });

    it('POST change-request : remarque trop courte, date mal formée', async () => {
      const res = await call('post', `/${REF}/change-request`, ACCOUNTS.administration, {
        remark: '  court  ',
        dueDate: '10/01/2027',
      });
      expectFields(res, [
        {
          path: 'remark',
          rule: 'MIN_LENGTH',
          message: "Écrivez ce que l'enseignant doit modifier.",
        },
        { path: 'dueDate', rule: 'FORMAT', message: 'Saisissez la date limite de resoumission.' },
      ]);
      expect(service.requestChanges).not.toHaveBeenCalled();
    });

    it('POST rejection : motif absent ou trop long', async () => {
      expectFields(await call('post', `/${REF}/rejection`, ACCOUNTS.administration, {}), [
        { path: 'reason', rule: 'REQUIRED', message: 'Écrivez le motif du refus.' },
      ]);
      expectFields(
        await call('post', `/${REF}/rejection`, ACCOUNTS.administration, {
          reason: 'M'.repeat(2001),
        }),
        [
          {
            path: 'reason',
            rule: 'MAX_LENGTH',
            message: 'Le motif fait 2 000 caractères au maximum.',
          },
        ],
      );
      expect(service.reject).not.toHaveBeenCalled();
    });
  });
});
