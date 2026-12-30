import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN,
  COLLEAGUE,
  HEAD,
  STUDENT,
  TEACHER,
  createTestApp,
  type TestApp,
} from '../testing/test-app.js';

const validPayload = (overrides: Record<string, unknown> = {}) => ({
  title: 'Détection d’anomalies réseau',
  description: 'Conception et évaluation d’un prototype de détection sur trafic fictif.',
  problem: 'Comment limiter les faux positifs tout en conservant une bonne sensibilité ?',
  objectives: 'Explorer des modèles supervisés et comparer leurs métriques.',
  expectedResults: 'Un prototype documenté et un rapport d’expérimentation.',
  technologies: ['Python', 'PostgreSQL', 'React'],
  domain: 'Cybersécurité',
  prerequisites: 'Réseaux et bases de données.',
  constraints: 'Données fictives uniquement.',
  capacity: 2,
  ...overrides,
});

describe('Subjects API — Lot 1 (US-04, US-05)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    delete process.env['PFE_IRIS_MAX_SUBJECTS'];
    test.reference.reset();
    await test.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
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
  });

  it('permet à un enseignant et à un chef de département de créer, consulter et modifier un brouillon', async () => {
    const createRes = await test.call(TEACHER, 'post', '/subjects', validPayload());
    expect(createRes.status).toBe(201);
    expect(createRes.body).toMatchObject({
      title: 'Détection d’anomalies réseau',
      status: 'draft',
      supervisorId: TEACHER.id,
      academicYearId: 'au-2026-2027',
      activeAssignmentsCount: 0,
      capacity: 2,
    });
    expect(test.reference.lastTokens.length).toBeGreaterThan(0);

    const id = createRes.body.id as string;
    const updateRes = await test.call(
      TEACHER,
      'put',
      `/subjects/${id}`,
      validPayload({ title: 'Détection d’anomalies v2', capacity: null }),
    );
    expect(updateRes.status).toBe(200);
    expect(updateRes.body).toMatchObject({ title: 'Détection d’anomalies v2', capacity: null });

    // department-head a les mêmes droits qu'un enseignant.
    const headCreate = await test.call(HEAD, 'post', '/subjects', validPayload());
    expect(headCreate.status).toBe(201);
    expect(headCreate.body.supervisorId).toBe(HEAD.id);

    const events = await test.prisma.subjectEvent.findMany({ where: { subjectId: id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ fromStatus: null, toStatus: 'draft', actorId: TEACHER.id });

    const audits = await test.prisma.auditEvent.findMany({ where: { entityId: id } });
    expect(audits.map((a) => a.action).sort()).toEqual(['subject.created', 'subject.updated']);
  });

  it('applique la portée 404 entre enseignants et masque les non-validés aux étudiants', async () => {
    const draft = await test.call(TEACHER, 'post', '/subjects', validPayload());
    const id = draft.body.id as string;

    // Collègue et étudiant reçoivent 404 sur un brouillon hors portée.
    expect((await test.call(COLLEAGUE, 'get', `/subjects/${id}`)).status).toBe(404);
    expect((await test.call(STUDENT, 'get', `/subjects/${id}`)).status).toBe(404);
    expect((await test.call(COLLEAGUE, 'put', `/subjects/${id}`, validPayload())).status).toBe(404);
    expect((await test.call(COLLEAGUE, 'post', `/subjects/${id}/submission`)).status).toBe(404);

    // Administration et propriétaire peuvent consulter.
    expect((await test.call(ADMIN, 'get', `/subjects/${id}`)).status).toBe(200);
    expect((await test.call(TEACHER, 'get', `/subjects/${id}`)).status).toBe(200);

    // Identifiant mal formé → 404 sans fuite d'erreur technique.
    expect((await test.call(ADMIN, 'get', '/subjects/pas-un-uuid')).status).toBe(404);

    // Listes filtrées par portée.
    const studentList = await test.call(STUDENT, 'get', '/subjects');
    expect(studentList.status).toBe(200);
    expect(studentList.body.data).toHaveLength(0);

    const colleagueList = await test.call(COLLEAGUE, 'get', '/subjects');
    expect(colleagueList.status).toBe(200);
    expect(colleagueList.body.data).toHaveLength(0);

    const teacherList = await test.call(TEACHER, 'get', '/subjects');
    expect(teacherList.status).toBe(200);
    expect(teacherList.body.data).toHaveLength(1);

    // Un sujet validé devient visible pour l'étudiant et les autres enseignants.
    await test.prisma.subject.update({ where: { id }, data: { status: 'validated' } });
    expect((await test.call(STUDENT, 'get', `/subjects/${id}`)).status).toBe(200);
    expect((await test.call(STUDENT, 'get', '/subjects')).body.data).toHaveLength(1);
    expect((await test.call(STUDENT, 'get', '/subjects?status=draft')).body.data).toHaveLength(0);
    expect((await test.call(COLLEAGUE, 'get', `/subjects/${id}`)).status).toBe(200);
  });

  it('filtre par recherche q (titre, domaine, technologie, encadrant)', async () => {
    await test.call(TEACHER, 'post', '/subjects', validPayload({ title: 'Portail web ESTIN' }));
    await test.call(ADMIN, 'get', '/subjects');
    const byTech = await test.call(ADMIN, 'get', '/subjects?q=postgre');
    expect(byTech.status).toBe(200);
    expect(byTech.body.data).toHaveLength(1);

    const bySupervisor = await test.call(ADMIN, 'get', `/subjects?q=${TEACHER.id}`);
    expect(bySupervisor.body.data).toHaveLength(1);

    const miss = await test.call(ADMIN, 'get', '/subjects?q=introuvable');
    expect(miss.body.data).toHaveLength(0);
  });

  it('soumet un brouillon, bloque édition/resoumission une fois soumis, et autorise la resoumission après to_revise', async () => {
    const draft = await test.call(TEACHER, 'post', '/subjects', validPayload());
    const id = draft.body.id as string;

    const submitRes = await test.call(TEACHER, 'post', `/subjects/${id}/submission`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.status).toBe('submitted');

    // Une fois soumis : édition et seconde soumission refusées (409).
    const editAfter = await test.call(TEACHER, 'put', `/subjects/${id}`, validPayload());
    expect(editAfter.status).toBe(409);
    expect(editAfter.body.code).toBe('PFE_IRIS_INVALID_TRANSITION');

    const doubleSubmit = await test.call(TEACHER, 'post', `/subjects/${id}/submission`);
    expect(doubleSubmit.status).toBe(409);

    // Passage simulé en to_revise : édition + resoumission autorisées.
    await test.prisma.subject.update({ where: { id }, data: { status: 'to_revise' } });
    const editRevise = await test.call(
      TEACHER,
      'put',
      `/subjects/${id}`,
      validPayload({ title: 'Sujet corrigé' }),
    );
    expect(editRevise.status).toBe(200);

    const resubmit = await test.call(TEACHER, 'post', `/subjects/${id}/submission`);
    expect(resubmit.status).toBe(200);
    expect(resubmit.body.status).toBe('submitted');

    const events = await test.prisma.subjectEvent.findMany({
      where: { subjectId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((e) => `${e.fromStatus ?? 'none'}->${e.toStatus}`)).toEqual([
      'none->draft',
      'draft->submitted',
      'to_revise->submitted',
    ]);
  });

  it('applique le quota PFE_IRIS_MAX_SUBJECTS sous appels concurrents sans double-compter to_revise', async () => {
    process.env['PFE_IRIS_MAX_SUBJECTS'] = '2';

    const s1 = (await test.call(TEACHER, 'post', '/subjects', validPayload({ title: 'Sujet un' })))
      .body.id as string;
    const s2 = (
      await test.call(TEACHER, 'post', '/subjects', validPayload({ title: 'Sujet deux' }))
    ).body.id as string;
    const s3 = (
      await test.call(TEACHER, 'post', '/subjects', validPayload({ title: 'Sujet trois' }))
    ).body.id as string;

    expect((await test.call(TEACHER, 'post', `/subjects/${s1}/submission`)).status).toBe(200);

    // Deux soumissions concurrentes pour la dernière place restante : exactement une réussit.
    const [r2, r3] = await Promise.all([
      test.call(TEACHER, 'post', `/subjects/${s2}/submission`),
      test.call(TEACHER, 'post', `/subjects/${s3}/submission`),
    ]);
    const statuses = [r2.status, r3.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const refused = r2.status === 409 ? r2 : r3;
    expect(refused.body.code).toBe('PFE_IRIS_QUOTA_EXCEEDED');

    // Un sujet to_revise peut être resoumis même lorsque le quota (2/2) est atteint.
    await test.prisma.subject.update({ where: { id: s1 }, data: { status: 'to_revise' } });
    const resubmit = await test.call(TEACHER, 'post', `/subjects/${s1}/submission`);
    expect(resubmit.status).toBe(200);
    expect(resubmit.body.status).toBe('submitted');
  });
});

describe('Subjects API — Lot 2 (US-06..10)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    test.reference.reset();
    await test.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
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
  });

  it('couvre le cycle complet draft → submitted → to_revise → submitted → in_review → validated → closed et son historique', async () => {
    const created = await test.call(TEACHER, 'post', '/subjects', validPayload());
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    expect((await test.call(TEACHER, 'post', `/subjects/${id}/submission`)).status).toBe(200);

    // Demande de modification sans commentaire refusée (422).
    const missingReviseComment = await test.call(ADMIN, 'post', `/subjects/${id}/decision`, {
      decision: 'to_revise',
    });
    expect(missingReviseComment.status).toBe(422);
    expect(missingReviseComment.body.detail.fields[0].path).toBe('comment');

    // Demande de modification avec observations (US-09).
    const revise = await test.call(ADMIN, 'post', `/subjects/${id}/decision`, {
      decision: 'to_revise',
      comment: 'Préciser le jeu de données fictif.',
    });
    expect(revise.status).toBe(200);
    expect(revise.body.status).toBe('to_revise');

    // Non publié pour les étudiants tant qu'il n'est pas validé.
    expect((await test.call(STUDENT, 'get', `/subjects/${id}`)).status).toBe(404);

    // Resoumission par l'enseignant puis passage en cours d'examen (US-05, US-10).
    expect((await test.call(TEACHER, 'post', `/subjects/${id}/submission`)).status).toBe(200);
    const review = await test.call(ADMIN, 'post', `/subjects/${id}/review`);
    expect(review.status).toBe(200);
    expect(review.body.status).toBe('in_review');

    // Validation (US-07) : visible dans le catalogue étudiant.
    const validate = await test.call(ADMIN, 'post', `/subjects/${id}/decision`, {
      decision: 'validated',
      comment: 'Conforme aux attentes.',
    });
    expect(validate.status).toBe(200);
    expect(validate.body.status).toBe('validated');
    expect((await test.call(STUDENT, 'get', `/subjects/${id}`)).status).toBe(200);

    // Clôture par administration uniquement (US-10) : masqué du catalogue étudiant.
    const close = await test.call(ADMIN, 'post', `/subjects/${id}/closure`, {
      comment: 'Clôture fin de campagne.',
    });
    expect(close.status).toBe(200);
    expect(close.body.status).toBe('closed');
    expect((await test.call(STUDENT, 'get', `/subjects/${id}`)).status).toBe(404);

    // Historique complet pour admin et propriétaire ; 404 pour collègue / ID invalide ; 403 pour étudiant.
    const adminHistory = await test.call(ADMIN, 'get', `/subjects/${id}/history`);
    expect(adminHistory.status).toBe(200);
    expect(
      adminHistory.body.data.map(
        (e: { fromStatus: string | null; toStatus: string; actorId: string }) =>
          `${e.fromStatus ?? 'none'}->${e.toStatus}:${e.actorId}`,
      ),
    ).toEqual([
      `none->draft:${TEACHER.id}`,
      `draft->submitted:${TEACHER.id}`,
      `submitted->to_revise:${ADMIN.id}`,
      `to_revise->submitted:${TEACHER.id}`,
      `submitted->in_review:${ADMIN.id}`,
      `in_review->validated:${ADMIN.id}`,
      `validated->closed:${ADMIN.id}`,
    ]);
    expect(adminHistory.body.data[2].comment).toBe('Préciser le jeu de données fictif.');

    expect((await test.call(TEACHER, 'get', `/subjects/${id}/history`)).status).toBe(200);
    expect((await test.call(COLLEAGUE, 'get', `/subjects/${id}/history`)).status).toBe(404);
    expect((await test.call(HEAD, 'get', `/subjects/${id}/history`)).status).toBe(404);
    expect((await test.call(ADMIN, 'get', '/subjects/pas-un-uuid/history')).status).toBe(404);
    expect((await test.call(STUDENT, 'get', `/subjects/${id}/history`)).status).toBe(403);
  });

  it('exige un motif pour un refus (US-08) et empêche la publication ou la réouverture', async () => {
    const id = (await test.call(TEACHER, 'post', '/subjects', validPayload())).body.id as string;
    await test.call(TEACHER, 'post', `/subjects/${id}/submission`);

    // Refus sans motif refusé (422).
    const missing = await test.call(ADMIN, 'post', `/subjects/${id}/decision`, {
      decision: 'rejected',
      comment: '   ',
    });
    expect(missing.status).toBe(422);
    expect(missing.body.detail.fields[0].path).toBe('comment');

    // Décision directe depuis submitted.
    const rejected = await test.call(ADMIN, 'post', `/subjects/${id}/decision`, {
      decision: 'rejected',
      comment: 'Hors périmètre PFE.',
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.status).toBe('rejected');

    // Étudiant ne voit pas un sujet refusé ; enseignant lit le motif dans l'historique.
    expect((await test.call(STUDENT, 'get', `/subjects/${id}`)).status).toBe(404);
    const history = await test.call(TEACHER, 'get', `/subjects/${id}/history`);
    expect(history.body.data.at(-1).comment).toBe('Hors périmètre PFE.');

    // Toute transition ou édition ultérieure est bloquée (409).
    expect((await test.call(TEACHER, 'put', `/subjects/${id}`, validPayload())).status).toBe(409);
    expect((await test.call(TEACHER, 'post', `/subjects/${id}/submission`)).status).toBe(409);
    expect((await test.call(ADMIN, 'post', `/subjects/${id}/review`)).status).toBe(409);
    expect(
      (await test.call(ADMIN, 'post', `/subjects/${id}/decision`, { decision: 'validated' }))
        .status,
    ).toBe(409);
    expect((await test.call(ADMIN, 'post', `/subjects/${id}/closure`)).status).toBe(409);
  });

  it('refuse toute transition incompatible et garantit l’atomicité sous décisions concurrentes', async () => {
    const id = (await test.call(TEACHER, 'post', '/subjects', validPayload())).body.id as string;

    // Depuis draft : review / decision / closure interdits.
    expect((await test.call(ADMIN, 'post', `/subjects/${id}/review`)).status).toBe(409);
    expect(
      (await test.call(ADMIN, 'post', `/subjects/${id}/decision`, { decision: 'validated' }))
        .status,
    ).toBe(409);
    expect((await test.call(ADMIN, 'post', `/subjects/${id}/closure`)).status).toBe(409);

    // Soumission puis deux décisions concurrentes : exactement une réussit (200) et une échoue (409).
    await test.call(TEACHER, 'post', `/subjects/${id}/submission`);
    const [d1, d2] = await Promise.all([
      test.call(ADMIN, 'post', `/subjects/${id}/decision`, { decision: 'validated' }),
      test.call(ADMIN, 'post', `/subjects/${id}/decision`, {
        decision: 'rejected',
        comment: 'Décision concurrente.',
      }),
    ]);
    expect([d1.status, d2.status].sort((a, b) => a - b)).toEqual([200, 409]);

    const events = await test.prisma.subjectEvent.findMany({ where: { subjectId: id } });
    expect(events).toHaveLength(3); // draft, submitted, une seule décision
  });

  it('autorise un chef de département à consulter l’historique de son propre sujet uniquement', async () => {
    const headSubject = (await test.call(HEAD, 'post', '/subjects', validPayload())).body
      .id as string;
    const teacherSubject = (await test.call(TEACHER, 'post', '/subjects', validPayload())).body
      .id as string;

    expect((await test.call(HEAD, 'get', `/subjects/${headSubject}/history`)).status).toBe(200);
    expect((await test.call(HEAD, 'get', `/subjects/${teacherSubject}/history`)).status).toBe(404);
  });
});
