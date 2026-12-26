import { setTimeout } from 'node:timers/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { lockPfeFile } from '../documents/pfe-file.js';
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
import {
  contentErrors,
  formatDay,
  readContent,
  type InternshipStatus,
} from './internship-rules.js';

const content = {
  organizationName: 'Sonatrach, division informatique',
  organizationAddress: 'Hydra, Alger',
  representativeName: 'Samir Cherif, directeur des systèmes d’information',
  coSupervisorName: 'Karim Mebarki',
  coSupervisorEmail: 'k.mebarki@sonatrach.dz',
  topic: 'Supervision du réseau',
  workProgram: 'Concevoir et déployer un tableau de bord de supervision.',
  startsOn: '2027-02-01',
  endsOn: '2027-06-30',
};
const OTHER_STUDENT: TestPerson = { id: 'etu-0084', roles: ['student'] };
const THIS_YEAR = '2026-2027';
const LAST_YEAR = '2025-2026';
const REASON = 'L’organisme n’a pas confirmé le co-encadrant.';
const TITLE = 'Supervision du réseau de l’organisme';
const DAY = 24 * 60 * 60 * 1000;
const normalized = readContent(content);

let test: TestApp;
beforeAll(async () => {
  test = await createTestApp();
});
afterAll(() => test.app.close());
beforeEach(async () => {
  await resetTestApp(test);
});

/** Sujet validé et affectation de l'étudiant, enregistrés directement ; renvoie l'affectation. */
async function assign(
  studentId = STUDENT.id,
  {
    supervisor = TEACHER,
    academicYear = THIS_YEAR,
    cancelled = false,
  }: { supervisor?: TestPerson; academicYear?: string; cancelled?: boolean } = {},
): Promise<string> {
  const subject = await test.prisma.subject.create({
    data: {
      title: TITLE,
      description: 'Un tableau de bord pour superviser le réseau de l’organisme.',
      academicYear,
      supervisorId: supervisor.id,
      status: 'approved',
    },
  });
  const assignment = await test.prisma.assignment.create({
    data: {
      studentId,
      subjectId: subject.id,
      assignedBy: supervisor.id,
      ...(cancelled
        ? { status: 'cancelled', cancelledBy: ADMIN.id, cancelledAt: test.clock.current }
        : {}),
    },
  });
  return assignment.id;
}

/** Déclaration enregistrée directement dans un statut donné. */
async function seed(
  assignmentId: string,
  status: InternshipStatus = 'submitted',
  data: Partial<Prisma.InternshipUncheckedCreateInput> = {},
): Promise<string> {
  const decided = status === 'approved' || status === 'rejected';
  const internship = await test.prisma.internship.create({
    data: {
      ...content,
      startsOn: new Date(content.startsOn),
      endsOn: new Date(content.endsOn),
      assignmentId,
      status,
      reason: status === 'rejected' ? REASON : null,
      ...(decided ? { decidedBy: ADMIN.id, decidedAt: test.clock.current } : {}),
      ...data,
    },
  });
  return internship.id;
}

const rowOf = (id: string) => test.prisma.internship.findUniqueOrThrow({ where: { id } });
const declare = (body: object = content, person = STUDENT) =>
  test.call(person, 'post', '/internships', body);
const correct = (id: string, body: object = content, person = STUDENT) =>
  test.call(person, 'put', `/internships/${id}`, body);
const withdraw = (id: string, person = STUDENT) =>
  test.call(person, 'post', `/internships/${id}/withdrawal`);
const decide = (id: string, body: object) =>
  test.call(ADMIN, 'post', `/internships/${id}/decision`, body);
const approval = { decision: 'approval' };
const rejection = { decision: 'rejection', reason: REASON };

describe('déclaration', () => {
  it('prend le sujet, l’encadrant et l’année de l’affectation', async () => {
    const assignmentId = await assign();
    test.reference.addStudent({ id: STUDENT.id, departmentId: 'dep-0003' });
    const response = await declare();
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      ...content,
      studentId: STUDENT.id,
      assignmentId,
      subjectTitle: TITLE,
      supervisorId: TEACHER.id,
      academicYear: THIS_YEAR,
      status: 'submitted',
      organizationCountry: 'DZ',
      confidentialReport: false,
      partnershipConfirmed: null,
      specialty: 'cybersecurity',
      reason: null,
      decidedBy: null,
      decidedAt: null,
      updatedAt: test.clock.current.toISOString(),
    });
    const stored = await test.prisma.$queryRaw<{ starts: string; ends: string }[]>`
      SELECT starts_on::text AS starts, ends_on::text AS ends FROM pfe_stages.internships`;
    expect(stored).toEqual([{ starts: content.startsOn, ends: content.endsOn }]);
  });

  it('garde l’année du sujet quelles que soient les dates du stage', async () => {
    await assign();
    const response = await declare({ ...content, startsOn: '2027-09-01', endsOn: '2028-01-31' });
    expect(response.body.academicYear).toBe(THIS_YEAR);
  });

  it.each([
    ['sans affectation', async () => undefined],
    ['avec une affectation annulée', () => assign(STUDENT.id, { cancelled: true })],
  ])('est impossible %s', async (_, arrange) => {
    await arrange();
    const response = await declare();
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_INTERNSHIP_ASSIGNMENT_REQUIRED');
    expect(await test.prisma.internship.count()).toBe(0);
  });

  it('vérifie le contenu avant de chercher une affectation', async () => {
    const response = await declare({ ...content, topic: '' });
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      detail: { fields: [{ path: 'topic', rule: 'REQUIRED' }] },
    });
  });

  it.each(['submitted', 'approved'] as const)(
    'une déclaration %s en interdit une seconde',
    async (status) => {
      await seed(await assign(), status);
      const response = await declare();
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_INTERNSHIP_ALREADY_DECLARED');
      expect(await test.prisma.internship.count()).toBe(1);
    },
  );

  it.each(['rejected', 'withdrawn'] as const)(
    'une déclaration %s ne compte pas',
    async (status) => {
      await seed(await assign(), status);
      expect((await declare()).status).toBe(201);
    },
  );

  it('des déclarations simultanées n’en enregistrent qu’une', async () => {
    const assignmentId = await assign();
    let requests: ReturnType<typeof declare>[] = [];
    // Le dossier est tenu le temps que les demandes arrivent : elles se le disputent alors vraiment.
    await test.prisma.$transaction(async (tx) => {
      await lockPfeFile(tx, assignmentId);
      requests = Array.from({ length: 8 }, () => declare());
      await setTimeout(500);
    });
    const responses = await Promise.all(requests);
    const codes = responses.map((response) => response.body.code ?? response.status);
    expect(codes.filter((code) => code === 201)).toHaveLength(1);
    expect(codes.filter((code) => code === 'PFE_STAGES_INTERNSHIP_ALREADY_DECLARED')).toHaveLength(
      7,
    );
    expect(await test.prisma.internship.count()).toBe(1);
  });
});

describe('correction et retrait par l’auteur', () => {
  it('corrige une déclaration en attente sans changer le PFE', async () => {
    const assignmentId = await assign();
    const id = await seed(assignmentId);
    const response = await correct(id, {
      ...content,
      topic: 'Nouveau thème du stage',
      organizationCountry: 'FR',
      confidentialReport: true,
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id,
      assignmentId,
      topic: 'Nouveau thème du stage',
      organizationCountry: 'FR',
      confidentialReport: true,
      status: 'submitted',
    });
  });

  it('revérifie la période et ne change rien', async () => {
    const id = await seed(await assign());
    const response = await correct(id, { ...content, endsOn: '2027-03-01' });
    expect(response.status).toBe(422);
    expect(formatDay((await rowOf(id)).endsOn)).toBe(content.endsOn);
  });

  it('retire une déclaration en attente, ce qui permet d’en refaire une', async () => {
    await assign();
    const { id } = (await declare()).body;
    const response = await withdraw(id);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'withdrawn', decidedAt: null, decidedBy: null });
    expect((await declare()).status).toBe(201);
  });

  it.each(['approved', 'rejected', 'withdrawn'] as const)(
    'une déclaration %s ne se corrige ni ne se retire',
    async (status) => {
      const id = await seed(await assign(), status);
      for (const response of [await correct(id), await withdraw(id)]) {
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('PFE_STAGES_INTERNSHIP_STATUS_INVALID');
      }
      expect((await rowOf(id)).status).toBe(status);
    },
  );

  it('la déclaration d’un autre, ou inconnue, répond 404', async () => {
    const id = await seed(await assign());
    const responses = [
      await correct(id, content, OTHER_STUDENT),
      await withdraw(id, OTHER_STUDENT),
      await correct('00000000-0000-4000-8000-000000000000'),
      await withdraw('pas-un-identifiant'),
    ];
    expect(responses.map((response) => response.status)).toEqual([404, 404, 404, 404]);
    expect((await rowOf(id)).status).toBe('submitted');
  });
});

describe('décision de la scolarité', () => {
  const effects = async () => ({
    audit: await test.prisma.auditEvent.findMany(),
    notifications: await test.prisma.notification.findMany(),
  });

  it.each([
    ['validation', approval, 'approved', null],
    ['validation avec un motif, ignoré', { ...approval, reason: REASON }, 'approved', null],
    [
      'validation en Algérie avec la confirmation, non retenue',
      { ...approval, partnershipConfirmed: true },
      'approved',
      null,
    ],
    ['refus motivé', rejection, 'rejected', REASON],
  ])('%s : statut, journal et avis', async (_, body, status, reason) => {
    const id = await seed(await assign());
    const response = await decide(id, body);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status,
      reason,
      partnershipConfirmed: null,
      decidedBy: ADMIN.id,
      decidedAt: test.clock.current.toISOString(),
    });

    const type = `internship_${status}`;
    const shared = {
      title: TITLE,
      organization: content.organizationName,
      ...(reason ? { reason } : {}),
    };
    const { audit, notifications } = await effects();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: ADMIN.id,
      action: type,
      entityType: 'internship',
      entityId: id,
    });
    expect(audit[0]?.details).toEqual({ ...shared, studentId: STUDENT.id, country: 'DZ' });
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      recipientId: STUDENT.id,
      type,
      link: `/stages/${id}`,
    });
    expect(notifications[0]?.params).toEqual({
      ...shared,
      internshipId: id,
      subjectId: response.body.subjectId,
    });
  });

  it('ne valide un stage à l’étranger qu’avec l’accord de partenariat', async () => {
    const id = await seed(await assign(), 'submitted', { organizationCountry: 'FR' });
    const refused = await decide(id, approval);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('PFE_STAGES_INTERNSHIP_PARTNERSHIP_REQUIRED');
    expect(await effects()).toEqual({ audit: [], notifications: [] });

    const approved = await decide(id, { ...approval, partnershipConfirmed: true });
    expect(approved.body).toMatchObject({ status: 'approved', partnershipConfirmed: true });
    const { audit } = await effects();
    expect(audit[0]?.details).toMatchObject({ country: 'FR', partnershipConfirmed: 'true' });
  });

  it('refuse un stage à l’étranger sans accord', async () => {
    const id = await seed(await assign(), 'submitted', { organizationCountry: 'FR' });
    const response = await decide(id, rejection);
    expect(response.body).toMatchObject({ status: 'rejected', partnershipConfirmed: null });
  });

  it.each(['approved', 'rejected', 'withdrawn'] as const)(
    'ne décide pas d’une déclaration %s',
    async (status) => {
      const id = await seed(await assign(), status);
      const response = await decide(id, rejection);
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_INTERNSHIP_STATUS_INVALID');
      expect(await effects()).toEqual({ audit: [], notifications: [] });
    },
  );

  it('répond 422 sans motif de refus et 404 pour une déclaration inconnue', async () => {
    const id = await seed(await assign());
    expect((await decide(id, { decision: 'rejection' })).status).toBe(422);
    expect((await decide('00000000-0000-4000-8000-000000000000', approval)).status).toBe(404);
    expect((await rowOf(id)).status).toBe('submitted');
  });

  it('annule tout si l’avis ne peut pas être écrit', async () => {
    const id = await seed(await assign());
    await test.prisma.$executeRaw`
      CREATE FUNCTION pfe_stages.fail_notification() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN RAISE EXCEPTION ''panne''; END'`;
    await test.prisma.$executeRaw`
      CREATE TRIGGER fail_notification BEFORE INSERT ON pfe_stages.notifications
      FOR EACH ROW EXECUTE FUNCTION pfe_stages.fail_notification()`;
    try {
      expect((await decide(id, approval)).status).toBe(500);
    } finally {
      await test.prisma.$executeRaw`DROP FUNCTION pfe_stages.fail_notification CASCADE`;
    }
    expect(await rowOf(id)).toMatchObject({ status: 'submitted', decidedAt: null });
    expect(await effects()).toEqual({ audit: [], notifications: [] });
  });
});

describe('affectation annulée pendant l’attente', () => {
  it('la déclaration ne se corrige ni ne se valide plus', async () => {
    const id = await seed(await assign(STUDENT.id, { cancelled: true }));
    for (const response of [await correct(id), await decide(id, approval)]) {
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_INTERNSHIP_ASSIGNMENT_CANCELLED');
    }
    expect((await rowOf(id)).status).toBe('submitted');
  });

  it('elle se retire ou se refuse encore', async () => {
    const assignmentId = await assign(STUDENT.id, { cancelled: true });
    expect((await withdraw(await seed(assignmentId))).status).toBe(200);
    expect((await decide(await seed(assignmentId), rejection)).status).toBe(200);
  });
});

describe('écritures simultanées', () => {
  const students = Array.from({ length: 6 }, (_, i) => ({
    id: `etu-010${i}`,
    roles: ['student'],
  }));
  const pending = async (person: TestPerson) => seed(await assign(person.id));

  it('corriger pendant la décision ne fait jamais valider un stage à l’étranger sans accord', async () => {
    for (const student of students) {
      const id = await pending(student);
      const [correction, decision] = await Promise.all([
        correct(id, { ...content, organizationCountry: 'FR' }, student),
        decide(id, approval),
      ]);
      const { status, organizationCountry } = await rowOf(id);
      // Soit la correction passe d'abord et la validation exige l'accord, soit l'inverse.
      expect([correction.status, decision.status, status, organizationCountry]).toEqual(
        correction.status === 200 ? [200, 409, 'submitted', 'FR'] : [409, 200, 'approved', 'DZ'],
      );
    }
  });

  it('retirer pendant la décision ne laisse passer que l’un des deux', async () => {
    for (const student of students) {
      const id = await pending(student);
      const [withdrawal, decision] = await Promise.all([
        withdraw(id, student),
        decide(id, approval),
      ]);
      expect([withdrawal.status, decision.status].sort()).toEqual([200, 409]);
      expect((await rowOf(id)).status).toBe(withdrawal.status === 200 ? 'withdrawn' : 'approved');
      expect(await test.prisma.auditEvent.count({ where: { entityId: id } })).toBe(
        decision.status === 200 ? 1 : 0,
      );
    }
  });
});

describe('liste', () => {
  /** Déclaration créée `days` jours avant maintenant, qui sert à la reconnaître. */
  const declared = async (assignmentId: string, status: InternshipStatus, days: number) =>
    seed(assignmentId, status, { createdAt: new Date(test.clock.current.getTime() - days * DAY) });

  beforeEach(async () => {
    const byColleague = { supervisor: COLLEAGUE };
    const cancelled = { ...byColleague, cancelled: true };
    await declared(await assign(STUDENT.id), 'approved', 5);
    await declared(await assign(STUDENT.id, { cancelled: true }), 'withdrawn', 50);
    await declared(
      await assign(STUDENT.id, { cancelled: true, academicYear: LAST_YEAR }),
      'rejected',
      400,
    );
    await declared(await assign(OTHER_STUDENT.id, byColleague), 'submitted', 3);
    await declared(await assign(OTHER_STUDENT.id, cancelled), 'submitted', 9);
    await declared(await assign(OTHER_STUDENT.id, cancelled), 'withdrawn', 1);
    await declared(await assign('etu-0099', { academicYear: LAST_YEAR }), 'approved', 300);
  });

  const listed = async (person: TestPerson, query = '') => {
    const response = await test.call(person, 'get', `/internships${query}`);
    expect(response.status).toBe(200);
    return (response.body.items as { createdAt: string }[]).map(
      ({ createdAt }) => (test.clock.current.getTime() - Date.parse(createdAt)) / DAY,
    );
  };

  it.each([
    ['l’étudiant : les siennes, toutes années', STUDENT, '', [5, 50, 400]],
    ['l’étudiant filtre par statut', STUDENT, '?status=rejected', [400]],
    ['le filtre d’année ignore l’étudiant', STUDENT, `?academicYear=${LAST_YEAR}`, [5, 50, 400]],
    ['un autre étudiant : les siennes', OTHER_STUDENT, '', [1, 3, 9]],
    ['l’encadrant : affectations actives de l’année', TEACHER, '', [5]],
    ['le filtre d’année ignore l’encadrant', TEACHER, '?academicYear=all', [5]],
    ['un autre encadrant', COLLEAGUE, '', [3]],
    ['un enseignant sans stagiaire', HEAD, '', []],
    ['la scolarité : attente d’abord, puis récentes', ADMIN, '', [9, 3, 1, 5, 50]],
    ['la scolarité filtre par statut', ADMIN, '?status=submitted', [9, 3]],
    ['la scolarité : toutes les années', ADMIN, '?academicYear=all', [9, 3, 1, 5, 50, 300, 400]],
    ['la scolarité : une année', ADMIN, `?academicYear=${LAST_YEAR}`, [300, 400]],
  ])('%s', async (_, person, query, days) => {
    expect(await listed(person, query)).toEqual(days);
  });

  it.each(['?status=perdu', '?academicYear=2026'])('refuse le filtre %s', async (query) => {
    expect((await test.call(ADMIN, 'get', `/internships${query}`)).status).toBe(422);
  });
});

describe('lecture d’une déclaration', () => {
  it.each([
    ['l’auteur', STUDENT, {}, 200],
    ['l’auteur, une ancienne année', STUDENT, { academicYear: LAST_YEAR }, 200],
    ['l’auteur, affectation annulée', STUDENT, { cancelled: true }, 200],
    ['la scolarité', ADMIN, { academicYear: LAST_YEAR }, 200],
    ['l’encadrant de l’année', TEACHER, {}, 200],
    ['l’encadrant d’une ancienne année', TEACHER, { academicYear: LAST_YEAR }, 404],
    ['l’encadrant d’une affectation annulée', TEACHER, { cancelled: true }, 404],
    ['un autre enseignant', COLLEAGUE, {}, 404],
    ['un autre étudiant', OTHER_STUDENT, {}, 404],
  ])('%s', async (_, person, assignment, status) => {
    const id = await seed(await assign(STUDENT.id, assignment));
    expect((await test.call(person, 'get', `/internships/${id}`)).status).toBe(status);
  });

  it('répond 404 pour une déclaration inconnue', async () => {
    const response = await test.call(ADMIN, 'get', '/internships/pas-un-identifiant');
    expect(response.status).toBe(404);
  });
});

describe('spécialité imprimée sur la convention', () => {
  const specialties = async (person: TestPerson) => {
    const response = await test.call(person, 'get', '/internships');
    expect(response.status).toBe(200);
    const items = response.body.items as { studentId: string; specialty: string | null }[];
    return Object.fromEntries(items.map((item) => [item.studentId, item.specialty]));
  };

  beforeEach(async () => {
    await seed(await assign(STUDENT.id));
    await seed(await assign(OTHER_STUDENT.id));
    test.reference.addStudent({ id: STUDENT.id, departmentId: 'dep-0002' });
  });

  it('donne à chaque déclaration celle de son étudiant, `null` s’il est inconnu', async () => {
    const expected = { [STUDENT.id]: 'ai_data_science', [OTHER_STUDENT.id]: null };
    expect(await specialties(ADMIN)).toEqual(expected);
    expect(await specialties(TEACHER)).toEqual(expected);
  });

  it('ne lit que la fiche de l’étudiant qui appelle', async () => {
    const students = vi.spyOn(test.reference, 'students');
    expect(await specialties(STUDENT)).toEqual({ [STUDENT.id]: 'ai_data_science' });
    expect(students).not.toHaveBeenCalled();
    students.mockRestore();
  });

  it.each([STUDENT, ADMIN])('laisse la ligne vide si le référentiel est en panne', async (who) => {
    test.reference.down = true;
    expect(Object.values(await specialties(who))).toContain(null);
  });
});

describe('durée : le code et la contrainte de la table', () => {
  it('acceptent les mêmes périodes, pour tous les débuts de quatre années', async () => {
    // L'expression de la contrainte telle que la base l'applique, évaluée sur des jours choisis.
    const [check] = await test.prisma.$queryRaw<{ expression: string }[]>`
      SELECT pg_get_expr(conbin, conrelid) AS expression
      FROM pg_constraint WHERE conname = 'internships_duration'`;
    // Autour de quatre mois (118 à 123 jours) et de six mois (181 à 184 jours).
    const periods = await test.prisma.$queryRawUnsafe<
      { startsOn: string; endsOn: string; accepted: boolean }[]
    >(`
      SELECT starts_on::text AS "startsOn", ends_on::text AS "endsOn", ${check?.expression} AS accepted
      FROM (
        SELECT day::date AS starts_on, day::date + length AS ends_on
        FROM generate_series('2026-01-01'::date, '2029-12-31', '1 day') AS day,
             unnest(ARRAY(SELECT generate_series(112, 128)) || ARRAY(SELECT generate_series(176, 190))) AS length
      ) AS periods`);
    const disagreements = periods.filter(
      ({ startsOn, endsOn, accepted }) =>
        accepted !== (contentErrors({ ...normalized, startsOn, endsOn }).length === 0),
    );
    expect(disagreements).toEqual([]);
    expect(new Set(periods.map(({ accepted }) => accepted)).size).toBe(2);
    expect(periods).toHaveLength(1461 * 32);
  });

  it.each([
    ['2026-08-31', '2027-02-27', '2027-02-28'],
    ['2027-02-01', '2027-07-31', '2027-08-01'],
    ['2028-02-29', '2028-08-28', '2028-08-29'],
  ])('à partir du %s, la table accepte %s et refuse %s', async (startsOn, last, tooLate) => {
    const assignmentId = await assign();
    const store = (endsOn: string) =>
      seed(assignmentId, 'withdrawn', { startsOn: new Date(startsOn), endsOn: new Date(endsOn) });
    await expect(store(last)).resolves.toEqual(expect.any(String));
    await expect(store(tooLate)).rejects.toThrow('internships_duration');
  });
});
