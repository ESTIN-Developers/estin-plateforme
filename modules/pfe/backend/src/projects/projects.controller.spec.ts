import { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { ProjectsService } from './projects.service.js';

/**
 * Accès aux routes des dossiers et des pièces (tag `projects` du contrat), sans base : le service est
 * remplacé par un bouchon. Pour chaque route : sans jeton → 401, rôle absent de `x-roles` → 403, rôle
 * autorisé → statut du contrat ; puis validation (422, 413, 400) avant tout appel au service.
 */

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1');

const PERSON = { id: 'etu-0083', firstName: 'Karim', lastName: 'Ouali' };
const SUPERVISOR = { id: 'ens-0010', firstName: 'Meriem', lastName: 'Lounis' };
const DOCUMENT = {
  id: 5,
  type: 'thesis',
  version: 1,
  fileName: 'PFE-2027-001_memoire_v1.pdf',
  size: PDF.length,
  uploadedAt: '2026-12-17T09:00:00.000Z',
  uploadedBy: PERSON,
};
const SUMMARY = {
  id: 3,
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
  supervisor: SUPERVISOR,
  complete: false,
  missingDocuments: ['plagiarism-report'],
  defenseRef: null,
};
const PROJECT = { ...SUMMARY, documents: [DOCUMENT], defense: null };
const PAGE = {
  data: [SUMMARY],
  pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
};

const service = {
  list: vi.fn(async () => PAGE),
  getMine: vi.fn(async () => ({ project: PROJECT })),
  listSupervised: vi.fn(async () => ({ data: [SUMMARY] })),
  get: vi.fn(async () => PROJECT),
  upload: vi.fn(async (..._args: unknown[]) => DOCUMENT),
  remind: vi.fn(async () => ({ recipients: ['etu-0083'] })),
  download: vi.fn(async () => ({
    fileName: 'PFE-2027-001_memoire_v1.pdf',
    size: PDF.length,
    stream: Readable.from([PDF]),
  })),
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

describe('API /api/v1/pfe/projects et /documents (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: ProjectsService, useValue: service }],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  type Method = 'get' | 'post';
  /** Pièce envoyée en multipart : champs texte puis fichier (`file`). */
  interface Upload {
    fields?: Record<string, string>;
    file?: { field?: string; content: Buffer; name?: string };
  }

  const call = (method: Method, path: string, personId?: string, upload?: Upload) => {
    let req = request(app.getHttpServer())[method](`${API}${path}`);
    if (personId) req = req.set('Authorization', `Bearer ${tokenFor(personId)}`);
    if (upload) {
      for (const [name, value] of Object.entries(upload.fields ?? {})) req = req.field(name, value);
      if (upload.file) {
        req = req.attach(
          upload.file.field ?? 'file',
          upload.file.content,
          upload.file.name ?? 'memoire.pdf',
        );
      }
    }
    return req;
  };

  const without = (...ids: string[]) => [...ALL, ACCOUNTS.noRole].filter((id) => !ids.includes(id));
  const THESIS: Upload = { fields: { type: 'thesis' }, file: { content: PDF } };

  const routes: {
    name: string;
    method: Method;
    path: string;
    upload?: Upload;
    allowed: string[];
    status: number;
  }[] = [
    {
      name: 'GET /projects (listProjects)',
      method: 'get',
      path: '/projects',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'GET /projects/mine (getMyProject)',
      method: 'get',
      path: '/projects/mine',
      allowed: [ACCOUNTS.student],
      status: 200,
    },
    {
      name: 'GET /projects/supervised (listSupervisedProjects)',
      method: 'get',
      path: '/projects/supervised',
      allowed: [ACCOUNTS.teacher, ACCOUNTS.departmentHead],
      status: 200,
    },
    {
      name: 'GET /projects/{projectId} (getProject)',
      method: 'get',
      path: '/projects/3',
      allowed: ALL,
      status: 200,
    },
    {
      name: 'POST /projects/{projectId}/documents (uploadProjectDocument)',
      method: 'post',
      path: '/projects/3/documents',
      upload: THESIS,
      allowed: [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead],
      status: 201,
    },
    {
      name: 'POST /projects/{projectId}/reminder (sendProjectReminder)',
      method: 'post',
      path: '/projects/3/reminder',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'GET /documents/{documentId}/file (downloadDocument)',
      method: 'get',
      path: '/documents/5/file',
      allowed: ALL,
      status: 200,
    },
  ];

  describe.each(routes)('$name', ({ method, path, upload, allowed, status }) => {
    it('sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const res = await call(method, path, undefined, upload);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
    });

    it.each(without(...allowed))(
      '%s (rôle absent de x-roles) → 403 AUTH_FORBIDDEN',
      async (personId) => {
        const res = await call(method, path, personId, upload);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('AUTH_FORBIDDEN');
      },
    );

    it.each(allowed)(`%s → ${status}`, async (personId) => {
      const res = await call(method, path, personId, upload);
      expect(res.status).toBe(status);
    });
  });

  describe('paramètres, corps et fichiers transmis au service', () => {
    const actor = (personId: string) => expect.objectContaining({ personId });

    it('les chemins fixes (mine, supervised) ne sont pas pris pour un identifiant', async () => {
      const mine = await call('get', '/projects/mine', ACCOUNTS.student).expect(200);
      expect(mine.body).toEqual({ project: PROJECT });
      const supervised = await call('get', '/projects/supervised', ACCOUNTS.teacher).expect(200);
      expect(supervised.body).toEqual({ data: [SUMMARY] });
      expect(service.getMine).toHaveBeenCalledWith(actor('etu-0083'));
      expect(service.listSupervised).toHaveBeenCalledWith(actor('ens-0010'));
      expect(service.get).not.toHaveBeenCalled();
    });

    it('GET /projects : filtre, recherche et page, valeurs par défaut comprises', async () => {
      const res = await call('get', '/projects', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual(PAGE);
      await call(
        'get',
        '/projects?filter=complete&q=%20ouali%20&page=2&pageSize=10',
        ACCOUNTS.administration,
      ).expect(200);
      expect(service.list.mock.calls).toEqual([
        [{ filter: 'all', page: 1, pageSize: 25 }],
        [{ filter: 'complete', q: 'ouali', page: 2, pageSize: 10 }],
      ]);
    });

    it("GET /projects/{projectId} : l'acteur et l'identifiant", async () => {
      const res = await call('get', '/projects/3', ACCOUNTS.departmentHead).expect(200);
      expect(res.body).toEqual(PROJECT);
      expect(service.get).toHaveBeenCalledWith(actor('ens-0009'), 3);
    });

    it('POST documents : type, attestation (false par défaut) et contenu du fichier', async () => {
      const res = await call('post', '/projects/3/documents', ACCOUNTS.student, THESIS).expect(201);
      expect(res.body).toEqual(DOCUMENT);
      expect(service.upload).toHaveBeenCalledWith(
        actor('etu-0083'),
        3,
        { type: 'thesis', attestation: false },
        PDF,
      );

      await call('post', '/projects/3/documents', ACCOUNTS.teacher, {
        fields: { type: ' authorization ', attestation: 'true' },
        file: { content: PDF, name: 'autorisation.pdf' },
      }).expect(201);
      await call('post', '/projects/3/documents', ACCOUNTS.teacher, {
        fields: { type: 'authorization', attestation: 'on' },
        file: { content: PDF },
      }).expect(201);
      await call('post', '/projects/3/documents', ACCOUNTS.teacher, {
        fields: { type: 'authorization', attestation: 'false' },
        file: { content: PDF },
      }).expect(201);
      expect(service.upload.mock.calls.slice(1).map((args) => args[2])).toEqual([
        { type: 'authorization', attestation: true },
        { type: 'authorization', attestation: true },
        { type: 'authorization', attestation: false },
      ]);
    });

    it('POST documents sans fichier : le service le constate (contenu absent)', async () => {
      await call('post', '/projects/3/documents', ACCOUNTS.student, {
        fields: { type: 'thesis' },
      }).expect(201);
      expect(service.upload).toHaveBeenCalledWith(
        actor('etu-0083'),
        3,
        { type: 'thesis', attestation: false },
        undefined,
      );
    });

    it("POST reminder : l'acteur et l'identifiant ; réponse 200 avec les destinataires", async () => {
      const res = await call('post', '/projects/3/reminder', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual({ recipients: ['etu-0083'] });
      expect(service.remind).toHaveBeenCalledWith(actor('adm-0001'), 3);
    });

    it('GET documents/{documentId}/file : PDF en pièce jointe, jamais mis en cache', async () => {
      const res = await call('get', '/documents/5/file', ACCOUNTS.student)
        .responseType('blob')
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-length']).toBe(String(PDF.length));
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename="PFE-2027-001_memoire_v1.pdf"; filename*=UTF-8''PFE-2027-001_memoire_v1.pdf`,
      );
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.body as Buffer).toEqual(PDF);
      expect(service.download).toHaveBeenCalledWith(actor('etu-0083'), 5);
    });
  });

  describe('validation (le service n’est pas appelé)', () => {
    const expectFields = (res: request.Response, fields: object[], code = 'VALIDATION_FAILED') => {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe(code);
      expect(res.body.detail.fields).toEqual(fields);
    };

    it.each([
      ['get', '/projects/x'],
      ['get', '/projects/0'],
      ['post', '/projects/x/reminder'],
    ] as const)(
      '%s %s : identifiant de dossier mal formé → 422 path.projectId',
      async (method, path) => {
        expectFields(await call(method, path, ACCOUNTS.administration), [
          {
            path: 'path.projectId',
            rule: 'FORMAT',
            message: "L'identifiant du dossier est un entier positif.",
          },
        ]);
      },
    );

    it('POST documents : identifiant de dossier mal formé → 422 path.projectId', async () => {
      expectFields(await call('post', '/projects/abc/documents', ACCOUNTS.student, THESIS), [
        {
          path: 'path.projectId',
          rule: 'FORMAT',
          message: "L'identifiant du dossier est un entier positif.",
        },
      ]);
      expect(service.upload).not.toHaveBeenCalled();
    });

    it('GET documents/{documentId}/file : identifiant mal formé → 422 path.documentId', async () => {
      expectFields(await call('get', '/documents/-1/file', ACCOUNTS.student), [
        {
          path: 'path.documentId',
          rule: 'FORMAT',
          message: "L'identifiant de la pièce est un entier positif.",
        },
      ]);
      expect(service.download).not.toHaveBeenCalled();
    });

    it('GET /projects : filtre inconnu, recherche trop longue, page hors bornes', async () => {
      expectFields(
        await call(
          'get',
          `/projects?filter=tous&q=${'a'.repeat(101)}&page=0&pageSize=101`,
          ACCOUNTS.administration,
        ),
        [
          {
            path: 'query.filter',
            rule: 'NOT_ALLOWED',
            message: 'Filtre possible : all, complete, incomplete, scheduled.',
          },
          {
            path: 'query.q',
            rule: 'MAX_LENGTH',
            message: 'La recherche fait 100 caractères au maximum.',
          },
          { path: 'query.page', rule: 'MINIMUM', message: 'La page va de 1 à 100 000.' },
          {
            path: 'query.pageSize',
            rule: 'MAXIMUM',
            message: 'Le nombre de dossiers par page va de 1 à 100.',
          },
        ],
      );
      expect(service.list).not.toHaveBeenCalled();
    });

    it('type de document inconnu → 422 PFE_DOCUMENT_TYPE_INVALID', async () => {
      const res = await call('post', '/projects/3/documents', ACCOUNTS.student, {
        fields: { type: 'memoire' },
        file: { content: PDF },
      });
      const message =
        "Ce type de pièce n'existe pas : choisissez authorization, thesis ou plagiarism-report.";
      expectFields(
        res,
        [{ path: 'type', rule: 'NOT_ALLOWED', message }],
        'PFE_DOCUMENT_TYPE_INVALID',
      );
      expect(res.body.message).toBe(message);
      expect(service.upload).not.toHaveBeenCalled();
    });

    it('rapport de soutenance → 422 PFE_DOCUMENT_TYPE_INVALID (il se dépose depuis la soutenance)', async () => {
      const res = await call('post', '/projects/3/documents', ACCOUNTS.teacher, {
        fields: { type: 'defense-report' },
        file: { content: PDF },
      });
      const message =
        'Le rapport de soutenance se dépose depuis la soutenance, par le président du jury.';
      expectFields(
        res,
        [{ path: 'type', rule: 'NOT_ALLOWED', message }],
        'PFE_DOCUMENT_TYPE_INVALID',
      );
      expect(service.upload).not.toHaveBeenCalled();
    });

    it('type absent, attestation illisible, champ inconnu → 422 VALIDATION_FAILED', async () => {
      expectFields(
        await call('post', '/projects/3/documents', ACCOUNTS.teacher, {
          fields: { attestation: 'peut-être', note: '20' },
          file: { content: PDF },
        }),
        [
          { path: 'type', rule: 'REQUIRED', message: 'Choisissez le type de pièce à déposer.' },
          {
            path: 'attestation',
            rule: 'TYPE',
            message: "L'attestation vaut true (cochée) ou false.",
          },
          { path: 'note', rule: 'NOT_ALLOWED', message: "Le champ note n'est pas accepté." },
        ],
      );
      expect(service.upload).not.toHaveBeenCalled();
    });

    it('fichier au-delà du plafond technique (52 Mo) → 413 PAYLOAD_TOO_LARGE', async () => {
      const res = await call('post', '/projects/3/documents', ACCOUNTS.student, {
        fields: { type: 'thesis' },
        file: { content: Buffer.alloc(52 * 1024 * 1024 + 1, 0x25) },
      });
      expect(res.status).toBe(413);
      expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
      expect(service.upload).not.toHaveBeenCalled();
    });

    it('fichier dans un autre champ que « file », ou deux fichiers → 400 REQUEST_MALFORMED', async () => {
      const other = await call('post', '/projects/3/documents', ACCOUNTS.student, {
        fields: { type: 'thesis' },
        file: { field: 'fichier', content: PDF },
      });
      expect(other.status).toBe(400);
      expect(other.body.code).toBe('REQUEST_MALFORMED');

      const two = await call('post', '/projects/3/documents', ACCOUNTS.student, THESIS).attach(
        'file',
        PDF,
        'autre.pdf',
      );
      expect(two.status).toBe(400);
      expect(two.body.code).toBe('REQUEST_MALFORMED');
      expect(service.upload).not.toHaveBeenCalled();
    });
  });
});
