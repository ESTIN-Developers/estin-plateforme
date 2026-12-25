import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Prisma } from '../generated/prisma/client.js';
import {
  ADMIN,
  COLLEAGUE,
  HEAD,
  STUDENT,
  TEACHER,
  createTestApp,
  resetTestApp,
  type TestApp,
  type TestPerson,
} from '../testing/test-app.js';
import type { SubjectStatus } from './subject-rules.js';

const content = {
  title: 'Plateforme de gestion des PFE',
  description: 'Concevoir une plateforme web qui couvre tout le cycle de vie des PFE.',
  problem: 'Le suivi des PFE se fait sur papier et par courriel.',
  objectives: 'Centraliser les propositions, candidatures et soutenances.',
  technologies: ['NestJS', 'Next.js'],
  domain: 'software',
  capacity: 2,
  specialties: ['ai_data_science', 'cybersecurity'],
};
const THIS_YEAR = '2026-2027';
const LAST_YEAR = '2025-2026';
const REASON = 'Le périmètre est trop large pour un PFE de six mois.';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let test: TestApp;
beforeAll(async () => {
  test = await createTestApp();
});
afterAll(() => test.app.close());
beforeEach(async () => {
  await resetTestApp(test);
});

/** Sujet enregistré directement dans un statut donné. */
async function seed(
  author: TestPerson,
  status: SubjectStatus,
  data: Partial<Prisma.SubjectUncheckedCreateInput> = {},
): Promise<string> {
  const subject = await test.prisma.subject.create({
    data: {
      ...content,
      academicYear: THIS_YEAR,
      supervisorId: author.id,
      status,
      reason: status === 'rejected' ? REASON : null,
      ...data,
    },
  });
  return subject.id;
}
const statusOf = async (id: string) =>
  (await test.prisma.subject.findUniqueOrThrow({ where: { id } })).status;

describe('création et modification', () => {
  it('crée un brouillon de l’année en cours et ouvre son historique', async () => {
    const created = await test.call(TEACHER, 'post', '/subjects', content);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      ...content,
      status: 'draft',
      academicYear: THIS_YEAR,
      supervisorId: TEACHER.id,
      reason: null,
      sourceId: null,
    });
    const events = await test.call(TEACHER, 'get', `/subjects/${created.body.id}/events`);
    expect(events.body.items).toMatchObject([
      { fromStatus: null, toStatus: 'draft', actorId: TEACHER.id },
    ]);
  });

  it('signale les champs invalides au format commun', async () => {
    const response = await test.call(TEACHER, 'post', '/subjects', { ...content, title: 'PFE' });
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      detail: { fields: [{ path: 'title', rule: 'MIN_LENGTH' }] },
    });
  });

  it.each(['draft', 'changes_requested'] as const)('modifie un sujet %s', async (status) => {
    const id = await seed(TEACHER, status);
    const response = await test.call(TEACHER, 'put', `/subjects/${id}`, {
      ...content,
      title: 'Nouveau titre',
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ title: 'Nouveau titre', status });
  });

  it.each(['submitted', 'in_review', 'approved', 'rejected', 'closed'] as const)(
    'un sujet %s est en lecture seule',
    async (status) => {
      const id = await seed(TEACHER, status);
      const update = await test.call(TEACHER, 'put', `/subjects/${id}`, content);
      const remove = await test.call(TEACHER, 'delete', `/subjects/${id}`);
      for (const response of [update, remove]) {
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('PFE_STAGES_SUBJECT_STATUS_INVALID');
      }
    },
  );

  it('supprime un brouillon', async () => {
    const id = await seed(TEACHER, 'draft');
    expect((await test.call(TEACHER, 'delete', `/subjects/${id}`)).status).toBe(204);
    expect(await test.prisma.subject.count()).toBe(0);
  });

  it('un collègue ne touche pas au sujet : 404 s’il est caché, 403 s’il est public', async () => {
    const hidden = await seed(TEACHER, 'draft');
    const visible = await seed(TEACHER, 'approved');
    expect((await test.call(COLLEAGUE, 'put', `/subjects/${hidden}`, content)).status).toBe(404);
    expect((await test.call(COLLEAGUE, 'put', `/subjects/${visible}`, content)).status).toBe(403);
  });
});

describe('soumission', () => {
  const submit = (id: string, person = TEACHER) =>
    test.call(person, 'post', `/subjects/${id}/submission`);

  it('soumet un brouillon complet', async () => {
    const response = await submit(await seed(TEACHER, 'draft'));
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'submitted',
      submittedAt: test.clock.current.toISOString(),
    });
  });

  it('liste ce qui manque et ne change rien', async () => {
    const id = await seed(TEACHER, 'draft', { problem: '', technologies: [], domain: null });
    const response = await submit(id);
    expect(response.status).toBe(422);
    const paths = response.body.detail.fields.map((field: { path: string }) => field.path);
    expect(paths.sort()).toEqual(['domain', 'problem', 'technologies']);
    expect(await statusOf(id)).toBe('draft');
  });

  it.each<[string, SubjectStatus[]]>([
    ['soumis, validé, renvoyé', ['submitted', 'approved', 'changes_requested']],
    ['complet, en vérification, soumis', ['closed', 'in_review', 'submitted']],
  ])('refuse un 4e sujet dans l’année (%s)', async (_name, others) => {
    for (const status of others) await seed(TEACHER, status);
    const response = await submit(await seed(TEACHER, 'draft'));
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_SUBJECT_LIMIT_REACHED');
    expect(response.body.message).toContain('Limite de 3 sujets atteinte');
  });

  it('ne compte ni refusés, ni brouillons, ni autres années, ni collègues', async () => {
    await seed(TEACHER, 'approved');
    await seed(TEACHER, 'approved');
    await seed(TEACHER, 'rejected');
    await seed(TEACHER, 'draft');
    await seed(TEACHER, 'approved', { academicYear: LAST_YEAR });
    await seed(COLLEAGUE, 'approved');
    expect((await submit(await seed(TEACHER, 'draft'))).status).toBe(200);
  });

  it('un sujet renvoyé garde sa place', async () => {
    await seed(TEACHER, 'approved');
    await seed(TEACHER, 'approved');
    expect((await submit(await seed(TEACHER, 'changes_requested'))).status).toBe(200);
  });

  it('des soumissions simultanées ne dépassent jamais la limite', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await seed(TEACHER, 'draft'));
    const statuses = (await Promise.all(ids.map((id) => submit(id)))).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 200, 200, 409, 409]);
    expect(await test.prisma.subject.count({ where: { status: 'submitted' } })).toBe(3);
  });

  it.each(['submitted', 'in_review', 'approved', 'rejected', 'closed'] as const)(
    'refuse de soumettre un sujet %s',
    async (status) => {
      expect((await submit(await seed(TEACHER, status))).status).toBe(409);
    },
  );

  it('le brouillon d’un collègue n’existe pas', async () => {
    expect((await submit(await seed(COLLEAGUE, 'draft'))).status).toBe(404);
  });

  it('le quota compte les places de l’année', async () => {
    await seed(TEACHER, 'approved');
    await seed(TEACHER, 'rejected');
    await seed(TEACHER, 'draft');
    await seed(TEACHER, 'approved', { academicYear: LAST_YEAR });
    const response = await test.call(TEACHER, 'get', '/subjects/quota');
    expect(response.body).toEqual({ academicYear: THIS_YEAR, used: 1, limit: 3 });
  });
});

describe('vérification par la scolarité', () => {
  const decide = (id: string, body: object) =>
    test.call(ADMIN, 'post', `/subjects/${id}/decision`, body);
  const review = (id: string) => test.call(ADMIN, 'post', `/subjects/${id}/review`);

  it.each<[SubjectStatus, string, string | undefined, SubjectStatus]>([
    ['submitted', 'approval', undefined, 'approved'],
    ['in_review', 'approval', undefined, 'approved'],
    ['in_review', 'rejection', REASON, 'rejected'],
    ['submitted', 'change_request', REASON, 'changes_requested'],
  ])('%s + %s : journalise et prévient l’auteur', async (from, decision, reason, to) => {
    const id = await seed(TEACHER, from);
    const response = await decide(id, { decision, reason });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: to,
      reason: reason ?? null,
      decidedAt: test.clock.current.toISOString(),
    });

    const details = { title: content.title, ...(reason ? { reason } : {}) };
    expect(await test.prisma.auditEvent.findMany()).toMatchObject([
      { actorId: ADMIN.id, action: `subject_${to}`, entityType: 'subject', entityId: id, details },
    ]);
    const inbox = await test.call(TEACHER, 'get', '/notifications');
    expect(inbox.body).toMatchObject({
      unreadCount: 1,
      items: [
        {
          type: `subject_${to}`,
          params: { ...details, subjectId: id },
          link: `/sujets/${id}`,
          read: false,
        },
      ],
    });
  });

  it('refuser sans motif est bloqué et ne laisse aucune trace', async () => {
    const id = await seed(TEACHER, 'submitted');
    const response = await decide(id, { decision: 'rejection', reason: ' ' });
    expect(response.status).toBe(422);
    expect(await statusOf(id)).toBe('submitted');
    expect(await test.prisma.auditEvent.count()).toBe(0);
    expect(await test.prisma.notification.count()).toBe(0);
  });

  it.each(['draft', 'approved', 'rejected', 'changes_requested', 'closed'] as const)(
    'ne décide pas d’un sujet %s',
    async (status) => {
      const id = await seed(TEACHER, status);
      expect((await decide(id, { decision: 'approval' })).status).toBe(409);
      expect((await review(id)).status).toBe(409);
      expect(await statusOf(id)).toBe(status);
    },
  );

  it('deux décisions simultanées : une seule passe', async () => {
    const id = await seed(TEACHER, 'submitted');
    const responses = await Promise.all([
      decide(id, { decision: 'approval' }),
      decide(id, { decision: 'rejection', reason: REASON }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await test.prisma.auditEvent.count()).toBe(1);
  });

  it('garde l’historique complet, du brouillon à la validation', async () => {
    const { body } = await test.call(TEACHER, 'post', '/subjects', content);
    const submit = () => test.call(TEACHER, 'post', `/subjects/${body.id}/submission`);
    await submit();
    await review(body.id);
    await decide(body.id, { decision: 'change_request', reason: REASON });
    await submit();
    await decide(body.id, { decision: 'approval' });
    const events = await test.call(ADMIN, 'get', `/subjects/${body.id}/events`);
    expect(events.body.items.map((e: { toStatus: string }) => e.toStatus)).toEqual([
      'draft',
      'submitted',
      'in_review',
      'changes_requested',
      'submitted',
      'approved',
    ]);
    expect(events.body.items[3]).toMatchObject({ reason: REASON, actorId: ADMIN.id });
  });

  it('un sujet inconnu ou un identifiant mal formé répond 404', async () => {
    expect((await decide(UNKNOWN_ID, { decision: 'approval' })).status).toBe(404);
    expect((await decide('abc', { decision: 'approval' })).status).toBe(404);
  });

  it('le journal d’audit refuse toute modification', async () => {
    await decide(await seed(TEACHER, 'submitted'), { decision: 'approval' });
    await expect(test.prisma.auditEvent.deleteMany()).rejects.toThrow();
    await expect(test.prisma.auditEvent.updateMany({ data: { actorId: 'x' } })).rejects.toThrow();
    expect(await test.prisma.auditEvent.count()).toBe(1);
  });
});

describe('visibilité', () => {
  const titles = async (person: TestPerson, query = '') => {
    const response = await test.call(person, 'get', `/subjects${query}`);
    expect(response.status).toBe(200);
    return response.body.items.map((item: { title: string }) => item.title).sort();
  };

  beforeEach(async () => {
    const ia = { specialties: ['ai_data_science'] };
    await seed(TEACHER, 'draft', { title: 'Brouillon', ...ia });
    await seed(TEACHER, 'approved', {
      title: 'Intrusions à 100%',
      domain: 'cybersecurity',
      technologies: ['Python'],
      specialties: ['cybersecurity'],
    });
    await seed(TEACHER, 'approved', { title: 'Ancien', academicYear: LAST_YEAR, ...ia });
    await seed(COLLEAGUE, 'closed', { title: 'Complet', ...ia });
    await seed(COLLEAGUE, 'submitted', { title: 'En attente', ...ia });
  });

  it.each<[string, TestPerson, string, string[]]>([
    ['étudiant : validés et complets de l’année', STUDENT, '', ['Complet', 'Intrusions à 100%']],
    [
      'étudiant : jamais les brouillons',
      STUDENT,
      '?status=draft',
      ['Complet', 'Intrusions à 100%'],
    ],
    [
      'étudiant : jamais les autres années',
      STUDENT,
      `?academicYear=${LAST_YEAR}`,
      ['Complet', 'Intrusions à 100%'],
    ],
    ['recherche sans casse', STUDENT, '?q=INTRUSION', ['Intrusions à 100%']],
    ['« % » est cherché tel quel', STUDENT, '?q=100%25', ['Intrusions à 100%']],
    ['« _ » est cherché tel quel', STUDENT, '?q=_', []],
    ['technologie sans casse', STUDENT, '?technology=python', ['Intrusions à 100%']],
    ['domaine', STUDENT, '?domain=software', ['Complet']],
    ['encadrant', STUDENT, `?supervisorId=${COLLEAGUE.id}`, ['Complet']],
    ['enseignant : les siens, cette année', TEACHER, '', ['Brouillon', 'Intrusions à 100%']],
    [
      'enseignant : toutes les années',
      TEACHER,
      '?academicYear=all',
      ['Ancien', 'Brouillon', 'Intrusions à 100%'],
    ],
    [
      'enseignant : pas ceux d’un collègue',
      TEACHER,
      `?supervisorId=${COLLEAGUE.id}`,
      ['Brouillon', 'Intrusions à 100%'],
    ],
    ['chef de département : les siens', HEAD, '', []],
    [
      'scolarité : tous ceux de l’année',
      ADMIN,
      '',
      ['Brouillon', 'Complet', 'En attente', 'Intrusions à 100%'],
    ],
    ['scolarité : à vérifier', ADMIN, '?status=submitted', ['En attente']],
    ['scolarité : par spécialité', ADMIN, '?specialty=cybersecurity', ['Intrusions à 100%']],
  ])('%s', async (_name, person, query, expected) => {
    expect(await titles(person, query)).toEqual(expected);
  });

  it('un filtre invalide répond 422', async () => {
    const response = await test.call(ADMIN, 'get', '/subjects?status=perdu');
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toMatchObject([{ path: 'query.status' }]);
  });

  it('l’étudiant ne voit que les sujets ouverts à sa spécialité, quoi qu’il demande', async () => {
    test.reference.addStudent({ id: STUDENT.id, departmentId: 'dep-0002' });
    expect(await titles(STUDENT)).toEqual(['Complet']);
    expect(await titles(STUDENT, '?specialty=cybersecurity')).toEqual(['Complet']);
    const other = await test.prisma.subject.findFirstOrThrow({
      where: { domain: 'cybersecurity' },
    });
    expect((await test.call(STUDENT, 'get', `/subjects/${other.id}`)).status).toBe(404);
  });

  it('une panne de l’annuaire est une erreur, jamais une liste ouverte', async () => {
    test.reference.down = true;
    expect((await test.call(STUDENT, 'get', '/subjects')).status).toBe(503);
  });

  it('un sujet caché répond 404', async () => {
    const id = await seed(TEACHER, 'draft');
    expect((await test.call(STUDENT, 'get', `/subjects/${id}`)).status).toBe(404);
    expect((await test.call(COLLEAGUE, 'get', `/subjects/${id}`)).status).toBe(404);
    expect((await test.call(TEACHER, 'get', `/subjects/${id}`)).status).toBe(200);
    expect((await test.call(ADMIN, 'get', `/subjects/${id}`)).status).toBe(200);
  });

  it('un sujet validé est visible aussitôt', async () => {
    const id = await seed(TEACHER, 'submitted', { title: 'Tout neuf' });
    expect(await titles(STUDENT, '?q=neuf')).toEqual([]);
    await test.call(ADMIN, 'post', `/subjects/${id}/decision`, { decision: 'approval' });
    expect(await titles(STUDENT, '?q=neuf')).toEqual(['Tout neuf']);
  });
});

describe('réutilisation', () => {
  const reuse = (id: string) => test.call(TEACHER, 'post', `/subjects/${id}/reuse`);

  it('copie un sujet d’une année précédente en brouillon vierge', async () => {
    const id = await seed(TEACHER, 'approved', { academicYear: LAST_YEAR, reason: 'ancien motif' });
    const response = await reuse(id);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      ...content,
      academicYear: THIS_YEAR,
      status: 'draft',
      reason: null,
      sourceId: id,
    });
    expect(response.body.id).not.toBe(id);
    expect(await statusOf(id)).toBe('approved');
  });

  it('refuse un sujet de l’année, celui d’un collègue, et cache un brouillon étranger', async () => {
    expect((await reuse(await seed(TEACHER, 'approved'))).status).toBe(409);
    const old = { academicYear: LAST_YEAR };
    expect((await reuse(await seed(COLLEAGUE, 'approved', old))).status).toBe(409);
    expect((await reuse(await seed(COLLEAGUE, 'draft', old))).status).toBe(404);
  });
});

describe('avis', () => {
  const add = (recipientId: string) =>
    test.prisma.notification.create({ data: { recipientId, type: 'subject_approved' } });

  it('chacun ne voit et ne marque que les siens', async () => {
    const mine = await add(TEACHER.id);
    const theirs = await add(COLLEAGUE.id);
    const inbox = await test.call(TEACHER, 'get', '/notifications');
    expect(inbox.body.items.map((item: { id: string }) => item.id)).toEqual([mine.id]);

    expect((await test.call(TEACHER, 'post', `/notifications/${theirs.id}/read`)).status).toBe(404);
    expect((await test.call(TEACHER, 'post', `/notifications/${mine.id}/read`)).status).toBe(204);
    expect((await test.call(TEACHER, 'post', `/notifications/${mine.id}/read`)).status).toBe(404);
    expect((await test.call(TEACHER, 'post', '/notifications/abc/read')).status).toBe(404);
  });

  it('tout marquer comme lu ne touche pas aux avis des autres', async () => {
    await add(TEACHER.id);
    await add(TEACHER.id);
    await add(COLLEAGUE.id);
    expect((await test.call(TEACHER, 'post', '/notifications/read')).status).toBe(204);
    expect((await test.call(TEACHER, 'get', '/notifications')).body.unreadCount).toBe(0);
    expect((await test.call(COLLEAGUE, 'get', '/notifications')).body.unreadCount).toBe(1);
  });
});
