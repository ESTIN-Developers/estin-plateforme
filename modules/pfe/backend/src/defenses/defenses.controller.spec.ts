import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { DefensesService } from './defenses.service.js';

/**
 * Accès aux routes des soutenances (tag `defenses` du contrat), sans base : le service est remplacé
 * par un bouchon. Pour chaque route : sans jeton → 401, rôle absent de `x-roles` → 403, rôle autorisé
 * → statut du contrat ; puis validation (422) avant tout appel au service.
 */

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1');

const PERSON = { id: 'etu-0083', firstName: 'Karim', lastName: 'Ouali' };
const SUPERVISOR = { id: 'ens-0010', firstName: 'Meriem', lastName: 'Lounis' };
const DEFENSE = {
  ref: 'S-0001',
  status: 'scheduled',
  projectId: 3,
  student: PERSON,
  subject: {
    ref: 'PFE-2027-001',
    title: 'Sujet',
    domain: 'IA',
    status: 'closed',
    supervisor: SUPERVISOR,
    capacity: 1,
    placesLeft: 0,
    applicationCount: 1,
    updatedAt: '2026-12-10T09:00:00.000Z',
  },
  start: '2027-06-18T08:00:00.000Z',
  end: '2027-06-18T09:00:00.000Z',
  room: { id: 'sal-c101', label: 'Salle C101' },
  jury: [{ ...SUPERVISOR, role: 'supervisor' }],
  myRole: null,
  decision: null,
  grade: null,
  remarks: null,
};
const PLANNING = { date: '2027-06-18', defenses: [DEFENSE] };
const VERIFICATION = {
  ok: true,
  checks: [{ code: 'ROOM', ok: true, message: 'Salle C101 libre de 09:00 à 10:00.' }],
  start: DEFENSE.start,
  end: DEFENSE.end,
};
const AVAILABILITY = { slots: [], rooms: [], jurors: [], planning: PLANNING };

const service = {
  planning: vi.fn(async () => PLANNING),
  availability: vi.fn(async () => AVAILABILITY),
  verify: vi.fn(async () => VERIFICATION),
  schedule: vi.fn(async () => DEFENSE),
  get: vi.fn(async () => DEFENSE),
  reschedule: vi.fn(async () => DEFENSE),
  cancel: vi.fn(async () => undefined),
  fileReport: vi.fn(async (..._args: unknown[]) => DEFENSE),
  archive: vi.fn(async () => DEFENSE),
};

/** Comptes de test de P1 : un par profil, et un compte sans rôle. */
const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;

const ALL = [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.administration];
const API = '/api/v1/pfe';

const SCHEDULE = {
  date: '2027-06-18',
  start: '09:00',
  roomId: 'sal-c101',
  presidentId: 'ens-0018',
  examinerId: 'ens-0002',
};

describe('API /api/v1/pfe/defenses (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: DefensesService, useValue: service }],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  type Method = 'get' | 'post' | 'patch';
  /** Rapport envoyé en multipart : champs texte puis fichier (`file`). */
  interface Upload {
    fields?: Record<string, string>;
    file?: { content: Buffer };
  }

  const call = (
    method: Method,
    path: string,
    personId?: string,
    body?: object,
    upload?: Upload,
  ) => {
    let req = request(app.getHttpServer())[method](`${API}${path}`);
    if (personId) req = req.set('Authorization', `Bearer ${tokenFor(personId)}`);
    if (upload) {
      for (const [name, value] of Object.entries(upload.fields ?? {})) req = req.field(name, value);
      if (upload.file) req = req.attach('file', upload.file.content, 'rapport.pdf');
      return req;
    }
    return body ? req.send(body) : req;
  };

  const without = (...ids: string[]) => [...ALL, ACCOUNTS.noRole].filter((id) => !ids.includes(id));
  const REPORT: Upload = { fields: { decision: 'passed' }, file: { content: PDF } };

  const routes: {
    name: string;
    method: Method;
    path: string;
    body?: object;
    upload?: Upload;
    allowed: string[];
    status: number;
  }[] = [
    {
      name: 'GET /defenses (listDefenses)',
      method: 'get',
      path: '/defenses',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /defenses (scheduleDefense)',
      method: 'post',
      path: '/defenses',
      body: { projectId: 3, ...SCHEDULE },
      allowed: [ACCOUNTS.administration],
      status: 201,
    },
    {
      name: 'GET /defenses/availability (getDefenseAvailability)',
      method: 'get',
      path: '/defenses/availability',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /defenses/verification (verifyDefenseSchedule)',
      method: 'post',
      path: '/defenses/verification',
      body: { projectId: 3, ...SCHEDULE },
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'GET /defenses/{ref} (getDefense)',
      method: 'get',
      path: '/defenses/S-0001',
      allowed: ALL,
      status: 200,
    },
    {
      name: 'PATCH /defenses/{ref} (rescheduleDefense)',
      method: 'patch',
      path: '/defenses/S-0001',
      body: SCHEDULE,
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /defenses/{ref}/cancellation (cancelDefense)',
      method: 'post',
      path: '/defenses/S-0001/cancellation',
      body: { reason: 'Jury indisponible' },
      allowed: [ACCOUNTS.administration],
      status: 204,
    },
    {
      name: 'POST /defenses/{ref}/report (uploadDefenseReport)',
      method: 'post',
      path: '/defenses/S-0001/report',
      upload: REPORT,
      allowed: [ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.administration],
      status: 201,
    },
    {
      name: 'POST /defenses/{ref}/archive (archiveDefense)',
      method: 'post',
      path: '/defenses/S-0001/archive',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
  ];

  describe.each(routes)('$name', ({ method, path, body, upload, allowed, status }) => {
    it('sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const res = await call(method, path, undefined, body, upload);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
    });

    it.each(without(...allowed))(
      '%s (rôle absent de x-roles) → 403 AUTH_FORBIDDEN',
      async (personId) => {
        const res = await call(method, path, personId, body, upload);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('AUTH_FORBIDDEN');
      },
    );

    it.each(allowed)(`%s → ${status}`, async (personId) => {
      const res = await call(method, path, personId, body, upload);
      expect(res.status).toBe(status);
    });
  });

  describe('paramètres et corps transmis au service', () => {
    const actor = (personId: string) => expect.objectContaining({ personId });

    it("le chemin fixe availability n'est pas pris pour une cote", async () => {
      const res = await call('get', '/defenses/availability', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual(AVAILABILITY);
      expect(service.availability).toHaveBeenCalledWith(actor('adm-0001'), undefined);
      expect(service.get).not.toHaveBeenCalled();
    });

    it('GET /defenses et /availability : date facultative', async () => {
      const res = await call('get', '/defenses', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual(PLANNING);
      await call('get', '/defenses?date=2027-06-19', ACCOUNTS.administration).expect(200);
      await call('get', '/defenses/availability?date=2027-06-19', ACCOUNTS.administration).expect(
        200,
      );
      expect(service.planning.mock.calls).toEqual([
        [actor('adm-0001'), undefined],
        [actor('adm-0001'), '2027-06-19'],
      ]);
      expect(service.availability).toHaveBeenCalledWith(actor('adm-0001'), '2027-06-19');
    });

    it('POST /defenses : corps nettoyé (espaces retirés, observations facultatives)', async () => {
      const res = await call('post', '/defenses', ACCOUNTS.administration, {
        projectId: 3,
        ...SCHEDULE,
        roomId: ' sal-c101 ',
        remarks: '  Prévoir un vidéoprojecteur.  ',
      }).expect(201);
      expect(res.body).toEqual(DEFENSE);
      expect(service.schedule).toHaveBeenCalledWith(actor('adm-0001'), {
        projectId: 3,
        ...SCHEDULE,
        remarks: 'Prévoir un vidéoprojecteur.',
      });
    });

    it('POST /defenses/verification : excludeRef facultatif ; réponse 200', async () => {
      const res = await call(
        'post',
        '/defenses/verification?excludeRef=S-0001',
        ACCOUNTS.administration,
        {
          projectId: 3,
          ...SCHEDULE,
        },
      ).expect(200);
      expect(res.body).toEqual(VERIFICATION);
      expect(service.verify).toHaveBeenCalledWith({ projectId: 3, ...SCHEDULE }, 'S-0001');
    });

    it("GET, PATCH, cancellation, archive : l'acteur et la cote", async () => {
      await call('get', '/defenses/S-0001', ACCOUNTS.student).expect(200);
      expect(service.get).toHaveBeenCalledWith(actor('etu-0083'), 'S-0001');
      await call('patch', '/defenses/S-0001', ACCOUNTS.administration, SCHEDULE).expect(200);
      expect(service.reschedule).toHaveBeenCalledWith(actor('adm-0001'), 'S-0001', SCHEDULE);
      const cancelled = await call(
        'post',
        '/defenses/S-0001/cancellation',
        ACCOUNTS.administration,
        {
          reason: '  Jury indisponible ',
        },
      ).expect(204);
      expect(cancelled.body).toEqual({});
      expect(service.cancel).toHaveBeenCalledWith(actor('adm-0001'), 'S-0001', {
        reason: 'Jury indisponible',
      });
      await call('post', '/defenses/S-0001/archive', ACCOUNTS.administration).expect(200);
      expect(service.archive).toHaveBeenCalledWith(actor('adm-0001'), 'S-0001');
    });

    it('POST report : décision, note (virgule acceptée, vide = absente) et contenu du fichier', async () => {
      await call('post', '/defenses/S-0001/report', ACCOUNTS.teacher, undefined, REPORT).expect(
        201,
      );
      await call('post', '/defenses/S-0001/report', ACCOUNTS.teacher, undefined, {
        fields: { decision: 'passed-with-corrections', grade: '15,5' },
        file: { content: PDF },
      }).expect(201);
      await call('post', '/defenses/S-0001/report', ACCOUNTS.administration, undefined, {
        fields: { decision: 'deferred', grade: ' ' },
        file: { content: PDF },
      }).expect(201);
      await call('post', '/defenses/S-0001/report', ACCOUNTS.teacher, undefined, {
        fields: { decision: 'passed' },
      }).expect(201);
      expect(service.fileReport.mock.calls).toEqual([
        [actor('ens-0010'), 'S-0001', { decision: 'passed' }, PDF],
        [actor('ens-0010'), 'S-0001', { decision: 'passed-with-corrections', grade: 15.5 }, PDF],
        [actor('adm-0001'), 'S-0001', { decision: 'deferred' }, PDF],
        [actor('ens-0010'), 'S-0001', { decision: 'passed' }, undefined],
      ]);
    });
  });

  describe('validation (le service n’est pas appelé)', () => {
    const expectFields = (res: request.Response, fields: object[]) => {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual(fields);
    };
    const REF_MESSAGE = 'La cote de la soutenance fait 20 caractères au maximum.';
    const longRef = 'S-'.padEnd(21, '9');

    it.each([
      ['get', `/defenses/${longRef}`],
      ['patch', `/defenses/${longRef}`],
      ['post', `/defenses/${longRef}/cancellation`],
      ['post', `/defenses/${longRef}/archive`],
    ] as const)('%s %s : cote trop longue → 422 path.ref', async (method, path) => {
      const body = method === 'patch' ? SCHEDULE : { reason: 'Jury indisponible' };
      expectFields(await call(method, path, ACCOUNTS.administration, body), [
        { path: 'path.ref', rule: 'MAX_LENGTH', message: REF_MESSAGE },
      ]);
      expect(service.get).not.toHaveBeenCalled();
      expect(service.reschedule).not.toHaveBeenCalled();
      expect(service.cancel).not.toHaveBeenCalled();
      expect(service.archive).not.toHaveBeenCalled();
    });

    it('POST report : cote trop longue → 422 path.ref', async () => {
      expectFields(
        await call('post', `/defenses/${longRef}/report`, ACCOUNTS.teacher, undefined, REPORT),
        [{ path: 'path.ref', rule: 'MAX_LENGTH', message: REF_MESSAGE }],
      );
      expect(service.fileReport).not.toHaveBeenCalled();
    });

    it('GET /defenses et /availability : date mal formée → 422 query.date', async () => {
      const field = {
        path: 'query.date',
        rule: 'FORMAT',
        message: 'Saisissez la date au format AAAA-MM-JJ.',
      };
      expectFields(await call('get', '/defenses?date=2027-02-30', ACCOUNTS.administration), [
        field,
      ]);
      expectFields(
        await call('get', '/defenses/availability?date=18/06/2027', ACCOUNTS.administration),
        [field],
      );
      expect(service.planning).not.toHaveBeenCalled();
      expect(service.availability).not.toHaveBeenCalled();
    });

    it('POST /defenses : champs absents ou mal formés, champ inconnu → 422', async () => {
      expectFields(
        await call('post', '/defenses', ACCOUNTS.administration, {
          projectId: 0,
          date: '2027-13-01',
          start: '9h',
          roomId: 'c101',
          presidentId: 'ens-12',
          remarks: 'x'.repeat(501),
          salleId: 4,
        }),
        [
          { path: 'projectId', rule: 'MINIMUM', message: 'Indiquez le dossier.' },
          {
            path: 'date',
            rule: 'FORMAT',
            message: 'Choisissez la date au format AAAA-MM-JJ.',
          },
          {
            path: 'start',
            rule: 'FORMAT',
            message: "Choisissez l'heure de début au format HH:MM.",
          },
          { path: 'roomId', rule: 'FORMAT', message: 'Choisissez la salle (identifiant sal-…).' },
          {
            path: 'presidentId',
            rule: 'FORMAT',
            message: 'Choisissez le président du jury (identifiant ens-NNNN).',
          },
          {
            path: 'examinerId',
            rule: 'REQUIRED',
            message: "Choisissez l'examinateur (identifiant ens-NNNN).",
          },
          {
            path: 'remarks',
            rule: 'MAX_LENGTH',
            message: 'Les observations font 500 caractères au maximum.',
          },
          { path: 'salleId', rule: 'NOT_ALLOWED', message: "Le champ salleId n'est pas accepté." },
        ],
      );
      expect(service.schedule).not.toHaveBeenCalled();
    });

    it('PATCH /defenses/{ref} : projectId refusé (le dossier ne change pas)', async () => {
      expectFields(
        await call('patch', '/defenses/S-0001', ACCOUNTS.administration, {
          ...SCHEDULE,
          projectId: 3,
        }),
        [
          {
            path: 'projectId',
            rule: 'NOT_ALLOWED',
            message: "Le champ projectId n'est pas accepté.",
          },
        ],
      );
      expect(service.reschedule).not.toHaveBeenCalled();
    });

    it('POST verification : excludeRef trop long → 422 query.excludeRef', async () => {
      expectFields(
        await call(
          'post',
          `/defenses/verification?excludeRef=${longRef}`,
          ACCOUNTS.administration,
          {
            projectId: 3,
            ...SCHEDULE,
          },
        ),
        [{ path: 'query.excludeRef', rule: 'MAX_LENGTH', message: REF_MESSAGE }],
      );
      expect(service.verify).not.toHaveBeenCalled();
    });

    it('POST cancellation : motif trop court → 422', async () => {
      expectFields(
        await call('post', '/defenses/S-0001/cancellation', ACCOUNTS.administration, {
          reason: ' ok ',
        }),
        [{ path: 'reason', rule: 'MIN_LENGTH', message: "Écrivez le motif de l'annulation." }],
      );
      expect(service.cancel).not.toHaveBeenCalled();
    });

    it('POST report : décision absente ou inconnue, note hors bornes, champ inconnu → 422', async () => {
      const DECISION =
        'Choisissez la décision du jury : passed, passed-with-corrections ou deferred.';
      const GRADE = 'Saisissez une note entre 0 et 20, par exemple 16,5.';
      expectFields(
        await call('post', '/defenses/S-0001/report', ACCOUNTS.teacher, undefined, {
          fields: { grade: '21', note: '20' },
          file: { content: PDF },
        }),
        [
          { path: 'decision', rule: 'REQUIRED', message: DECISION },
          { path: 'grade', rule: 'MAXIMUM', message: GRADE },
          { path: 'note', rule: 'NOT_ALLOWED', message: "Le champ note n'est pas accepté." },
        ],
      );
      expectFields(
        await call('post', '/defenses/S-0001/report', ACCOUNTS.teacher, undefined, {
          fields: { decision: 'ADMIS', grade: 'seize' },
          file: { content: PDF },
        }),
        [
          { path: 'decision', rule: 'NOT_ALLOWED', message: DECISION },
          { path: 'grade', rule: 'TYPE', message: GRADE },
        ],
      );
      expectFields(
        await call('post', '/defenses/S-0001/report', ACCOUNTS.teacher, undefined, {
          fields: { decision: 'passed', grade: '15.555' },
          file: { content: PDF },
        }),
        [{ path: 'grade', rule: 'FORMAT', message: GRADE }],
      );
      expect(service.fileReport).not.toHaveBeenCalled();
    });
  });
});
