import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { CONTROL_CHARACTER_MESSAGE } from './validation.js';

/**
 * LOG-2 (recette du 2026-12-18) : un caractère nul (U+0000) dans une saisie donnait 500 (PostgreSQL
 * refuse l'octet 0x00 dans un `text`). Les requêtes exactes de la recette, à travers l'API du
 * module : 422 VALIDATION_FAILED sur le champ (corps, requête), 404 pour une cote, jamais 5xx.
 * La base est remplacée par un objet vide : une requête qui passerait la validation donnerait 500.
 */
describe('caractères de contrôle dans les saisies (LOG-2)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    let tokenFor: (personId: string, claims?: Record<string, unknown>) => string;
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: PfePrismaService, useValue: {} }],
    }));
    // Tous les rôles : le guard laisse passer chaque route, seule la validation décide.
    token = tokenFor('adm-0001', {
      roles: ['student', 'teacher', 'department-head', 'administration'],
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  const send = (method: 'get' | 'post' | 'put', path: string, body?: object) => {
    const req = request(app.getHttpServer())
      [method](`/api/v1/pfe${path}`)
      .set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };

  it.each([
    ['/subjects/catalog?q=a%00b', 'query.q'],
    ['/subjects/catalog?domain=a%00b', 'query.domain'],
    ['/activity-log?q=a%00b', 'query.q'],
    ['/assignments?q=a%00b', 'query.q'],
    ['/projects?q=a%01b', 'query.q'],
    ['/applications/received?subjectRef=PFE%00', 'query.subjectRef'],
  ])('GET %s → 422 sur %s', async (path, field) => {
    const res = await send('get', path);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      detail: { fields: [{ path: field, rule: 'FORMAT', message: CONTROL_CHARACTER_MESSAGE }] },
    });
  });

  it.each([
    ['/subjects/PFE-2027-001%00', "Ce sujet n'existe pas."],
    ['/subjects/PFE-2027-001%00/eligibility', "Ce sujet n'existe pas."],
    ['/subjects/PFE-2027-001%00/history', "Ce sujet n'existe pas."],
    ['/defenses/S-0001%00', "Cette soutenance n'existe pas."],
  ])('GET %s → 404 (cote impossible)', async (path, message) => {
    const res = await send('get', path);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ code: 'RESOURCE_NOT_FOUND', message });
  });

  it.each([
    ['post', '/subjects', { title: 'QA titre \u0000 nul' }, 'title'],
    ['post', '/applications', { subjectRef: 'PFE-2027-003\u0000' }, 'subjectRef'],
    [
      'put',
      '/rooms-availability/sal-b101',
      { available: true, remark: 'remarque \u0000' },
      'remark',
    ],
    [
      'post',
      '/subjects/PFE-2027-001/rejection',
      { reason: 'Motif suffisamment long \u0000' },
      'reason',
    ],
    [
      'post',
      '/defenses',
      {
        projectId: 1,
        date: '2027-06-15',
        start: '09:00',
        roomId: 'sal-c101\u0000',
        presidentId: 'ens-0009',
        examinerId: 'ens-0018',
      },
      'roomId',
    ],
  ] as const)('%s %s (caractère nul) → 422 sur %s', async (method, path, body, field) => {
    const res = await send(method, path, body);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.detail.fields).toEqual([expect.objectContaining({ path: field })]);
  });

  it('PUT /rooms-availability/{roomId} : identifiant avec un caractère de contrôle → 422 sur path.roomId', async () => {
    const res = await send('put', '/rooms-availability/sal-b101%00', { available: true });
    expect(res.status).toBe(422);
    expect(res.body.detail.fields).toEqual([
      expect.objectContaining({ path: 'path.roomId', rule: 'FORMAT' }),
    ]);
  });
});
