import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  localDay,
  localInstant,
  pfeTimeZone,
  readableDate,
  toDateColumn,
} from '../common/dates.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Prisma, TypeDocument } from '../generated/prisma/client.js';
import type { Student, Teacher } from '../referentiel/referentiel.client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { waitForLockWait } from '../testing/lock-wait.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Règles de l'ancienne programmation des soutenances (code:apps/api/src/modules/soutenance/
 * soutenance.service.ts : `verifier`, `programmer`, `modifier`, `annuler`, `detail`, `mesJurys`,
 * `deposerRapport`, `archiver` ; planning.service.ts : `planning`, `creneaux`, `jures`) et cas
 * « Soutenances » de code:apps/api/test/parcours.e2e-spec.ts, sur une vraie base (base jetable), à
 * travers l'API du module. Conflits (Review Focus 5) : même salle ou même membre de jury sur des
 * créneaux qui se chevauchent → 409 PFE_SCHEDULE_CONFLICT, y compris entre deux programmations
 * simultanées (verrou du planning).
 *
 * Personnes : comptes de test de P1 ; `ens-0999` est un enseignant inconnu du référentiel.
 */

const API = '/api/v1/pfe';
const ADMIN = 'adm-0001';
/** Encadrant de S1 (Ouali et Mansouri). */
const TEACHER = 'ens-0010';
/** Chef de département, encadrant de S2 (Boukhalfa). */
const HEAD = 'ens-0009';
const PRESIDENT = 'ens-0018';
const EXAMINER = 'ens-0002';
const OTHER = 'ens-0001';
/** Cheffe d'un autre département, sans lien avec les dossiers de S1. */
const OUTSIDER = 'ens-0017';
const UNKNOWN_TEACHER = 'ens-0999';
const STUDENT = 'etu-0083';
const STUDENT_2 = 'etu-0001';
const STUDENT_3 = 'etu-0055';
const NAMES = [
  'Karim',
  'Ouali',
  'Idir',
  'Boukhalfa',
  'Nassim',
  'Mansouri',
  'Meriem',
  'Lounis',
  'Saidi',
  'Lina',
  'Rayan',
  'Yahiaoui',
  'Amina',
  'Ferhat',
  'Yasmine',
  'Cherif',
];

const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'latin1');

const timeZone = pfeTimeZone();
const today = localDay(new Date(), timeZone);
/** Jours de soutenance, dans un mois. */
const D = addDays(today, 30);
const D2 = addDays(today, 31);
const at = (day: string, time: string) => localInstant(day, time, timeZone);
const iso = (day: string, time: string) => at(day, time).toISOString();
const readable = (day: string) => readableDate(toDateColumn(day));

const student = (id: string, firstName: string, lastName: string): Student => ({
  id,
  firstName,
  lastName,
  email: null,
  registrationNumber: `2022-${id.slice(-4)}`,
  cohortId: 'pro-2026-3cs-ia',
  groupId: null,
  level: '3CS',
  departmentId: 'dep-ia',
  academicYearId: 'au-2026-2027',
  status: 'enrolled',
});

const teacher = (id: string, firstName: string, lastName: string): Teacher => ({
  id,
  firstName,
  lastName,
  email: null,
  departmentId: 'dep-ia',
  domains: [],
});

describe('soutenances (base réelle)', () => {
  let db: PfeTestDatabase;
  let storageDir: string;
  let app: INestApplication;
  let prisma: PfePrismaService;
  let tokenFor: (personId: string) => string;
  const referentiel = new FakeReferentiel();
  const previousUrl = process.env['PFE_DATABASE_URL'];
  const previousStorage = process.env['PFE_STORAGE_DIR'];

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    db.migrate();
    storageDir = await mkdtemp(join(tmpdir(), 'pfe-storage-defenses-'));
    process.env['PFE_DATABASE_URL'] = db.url;
    process.env['PFE_STORAGE_DIR'] = storageDir;
    ({ app, prisma, tokenFor } = await createPfeTestApp({ referentiel }));
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      if (previousUrl === undefined) delete process.env['PFE_DATABASE_URL'];
      else process.env['PFE_DATABASE_URL'] = previousUrl;
      if (previousStorage === undefined) delete process.env['PFE_STORAGE_DIR'];
      else process.env['PFE_STORAGE_DIR'] = previousStorage;
      await db?.drop();
      if (storageDir) await rm(storageDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    // Le journal est en ajout seul (déclencheur) : il n'est jamais vidé.
    await prisma.notification.deleteMany();
    await prisma.juryMembre.deleteMany();
    await prisma.soutenance.deleteMany();
    await prisma.document.deleteMany();
    await prisma.affectation.deleteMany();
    await prisma.candidature.deleteMany();
    await prisma.sujet.deleteMany();
    await prisma.campagne.deleteMany();
    await prisma.plageSoutenance.deleteMany();
    await prisma.juryEligibilite.deleteMany();
    await prisma.disponibiliteSalle.deleteMany();
    await rm(storageDir, { recursive: true, force: true });
    await mkdir(storageDir);
    referentiel.people.clear();
    referentiel.students.clear();
    referentiel.teachers.clear();
    referentiel.rooms.clear();
    referentiel.unavailable = false;
    referentiel.addStudents(
      student(STUDENT, 'Karim', 'Ouali'),
      student(STUDENT_2, 'Idir', 'Boukhalfa'),
      student(STUDENT_3, 'Nassim', 'Mansouri'),
    );
    referentiel.addTeachers(
      teacher(TEACHER, 'Meriem', 'Lounis'),
      teacher(HEAD, 'Idir', 'Saidi'),
      teacher(PRESIDENT, 'Lina', 'Boukhalfa'),
      teacher(EXAMINER, 'Rayan', 'Yahiaoui'),
      teacher(OTHER, 'Amina', 'Ferhat'),
      teacher(OUTSIDER, 'Yasmine', 'Cherif'),
    );
    referentiel.addRooms(
      { id: 'sal-c101', label: 'Salle C101', capacity: 30 },
      { id: 'sal-c102', label: 'Salle C102', capacity: 20 },
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const auth = (personId: string) => ({ Authorization: `Bearer ${tokenFor(personId)}` });
  const get = (path: string, personId: string) =>
    request(app.getHttpServer()).get(`${API}${path}`).set(auth(personId));
  const post = (path: string, personId: string, body?: object) => {
    const req = request(app.getHttpServer()).post(`${API}${path}`).set(auth(personId));
    return body ? req.send(body) : req;
  };
  const patch = (path: string, personId: string, body: object) =>
    request(app.getHttpServer()).patch(`${API}${path}`).set(auth(personId)).send(body);
  /** Rapport de soutenance en multipart : décision, note facultative, fichier `file`. */
  const report = (
    ref: string,
    personId: string,
    fields: Record<string, string>,
    content: Buffer | null = PDF,
  ) => {
    let req = request(app.getHttpServer())
      .post(`${API}/defenses/${ref}/report`)
      .set(auth(personId));
    for (const [name, value] of Object.entries(fields)) req = req.field(name, value);
    return content ? req.attach('file', content, 'rapport_karim_ouali.pdf') : req;
  };

  const storedFiles = async () =>
    (await readdir(storageDir, { recursive: true })).filter((name) => name.endsWith('.pdf')).length;
  const maxJournalId = async () =>
    (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;
  const journalSince = (before: number) =>
    prisma.journalEntry.findMany({ where: { id: { gt: before } }, orderBy: { id: 'asc' } });
  const expectNoNames = (texts: (string | null)[]) => {
    for (const text of texts) {
      for (const name of NAMES)
        expect(text ?? '', `« ${name} » dans « ${text} »`).not.toContain(name);
    }
  };

  async function campaign(data: Partial<Prisma.CampagneCreateInput> = {}) {
    return prisma.campagne.create({
      data: {
        annee: '2026-2027',
        active: true,
        finPropositions: toDateColumn(addDays(today, -60)),
        publicationSujets: toDateColumn(addDays(today, -50)),
        ouvertureCandidatures: toDateColumn(addDays(today, -50)),
        clotureCandidatures: toDateColumn(addDays(today, -40)),
        dureeSoutenanceMin: 60,
        tailleMaxDocumentMo: 10,
        ...data,
      },
    });
  }

  const subject = (campagneId: number, ref: string, teacherId: string) =>
    prisma.sujet.create({
      data: {
        ref,
        campagneId,
        teacherId,
        titre: `Sujet ${ref}`,
        domaine: 'Intelligence artificielle',
        description: 'Description',
        problematique: 'Problématique',
        objectifs: ['Un prototype'],
        technologies: ['TypeScript'],
        competences: 'Programmation',
        capacite: 2,
        statut: 'CLOTURE',
      },
    });

  let keyCounter = 0;
  /** Pièces posées directement en base (sans fichier). */
  const addDocuments = async (affectationId: number, types: TypeDocument[]) => {
    for (const type of types) {
      keyCounter += 1;
      await prisma.document.create({
        data: {
          affectationId,
          type,
          version: 1,
          nomFichier: `piece_${keyCounter}.pdf`,
          cleStockage: `2026/fixture-${keyCounter}.pdf`,
          taille: 10,
          sha256: '0'.repeat(64),
          deposeParId: STUDENT,
        },
      });
    }
  };
  const COMPLETE: TypeDocument[] = ['AUTORISATION', 'MEMOIRE', 'PLAGIAT'];

  const assign = async (sujetId: number, studentId: string, complete = true) => {
    const candidature = await prisma.candidature.create({
      data: { sujetId, studentId, statut: 'ACCEPTEE' },
    });
    const project = await prisma.affectation.create({
      data: { studentId, sujetId, candidatureId: candidature.id, affecteParId: ADMIN },
    });
    if (complete) await addDocuments(project.id, COMPLETE);
    return project;
  };

  /**
   * Campagne en cours (soutenances de 60 min), plages le jour D (08:00–12:00, 14:00–17:00) et D2
   * (08:00–12:00) ; S1 (PFE-2027-001, ens-0010) avec Ouali (p1) et Mansouri (p3) ; S2
   * (PFE-2027-002, ens-0009) avec Boukhalfa (p2). Dossiers complets.
   */
  async function scenario() {
    const current = await campaign();
    await prisma.plageSoutenance.createMany({
      data: [
        { date: toDateColumn(D), debut: '08:00', fin: '12:00' },
        { date: toDateColumn(D), debut: '14:00', fin: '17:00' },
        { date: toDateColumn(D2), debut: '08:00', fin: '12:00' },
      ],
    });
    const s1 = await subject(current.id, 'PFE-2027-001', TEACHER);
    const s2 = await subject(current.id, 'PFE-2027-002', HEAD);
    const p1 = await assign(s1.id, STUDENT);
    const p2 = await assign(s2.id, STUDENT_2);
    const p3 = await assign(s1.id, STUDENT_3);
    return { current, s1, s2, p1, p2, p3 };
  }

  /** Programmation de p1 par défaut : D à 09:00, salle C101, président ens-0018, examinateur ens-0002. */
  const plan = (projectId: number, data: Record<string, unknown> = {}) => ({
    projectId,
    date: D,
    start: '09:00',
    roomId: 'sal-c101',
    presidentId: PRESIDENT,
    examinerId: EXAMINER,
    ...data,
  });
  /** Jury de p2 sans membre commun avec celui de p1 : ens-0001 et ens-0017 (encadrant ens-0009). */
  const planP2 = (projectId: number, data: Record<string, unknown> = {}) =>
    plan(projectId, { presidentId: OTHER, examinerId: OUTSIDER, ...data });

  /** Soutenance posée directement en base (par exemple déjà passée). */
  const defenseRow = (
    affectationId: number,
    ref: string,
    start: Date,
    jury: { president: string; examiner: string; supervisor: string },
    data: Partial<Prisma.SoutenanceCreateInput> = {},
  ) =>
    prisma.soutenance.create({
      data: {
        ref,
        affectation: { connect: { id: affectationId } },
        roomId: 'sal-c101',
        debut: start,
        fin: new Date(start.getTime() + 60 * 60_000),
        programmeeParId: ADMIN,
        jury: {
          create: [
            { teacherId: jury.president, role: 'PRESIDENT' },
            { teacherId: jury.examiner, role: 'EXAMINATEUR' },
            { teacherId: jury.supervisor, role: 'ENCADRANT' },
          ],
        },
        ...data,
      },
    });
  const P2_JURY = { president: PRESIDENT, examiner: EXAMINER, supervisor: HEAD };
  const twoHoursAgo = () => new Date(Date.now() - 2 * 60 * 60_000);

  type CheckBody = { code: string; ok: boolean; message: string; detail?: Record<string, unknown> };
  const failed = (checks: CheckBody[]) => checks.filter((check) => !check.ok);

  // ------------------------------------------------------------------ Programmation

  describe('programmation', () => {
    it("programme la soutenance quand tout est libre, avec l'encadrant au jury", async () => {
      const { p1 } = await scenario();
      const before = await maxJournalId();

      const res = await post('/defenses', ADMIN, {
        ...plan(p1.id),
        remarks: 'Prévoir un vidéoprojecteur HDMI.',
      }).expect(201);

      expect(res.body).toEqual({
        ref: expect.stringMatching(/^S-\d{4}$/),
        status: 'scheduled',
        projectId: p1.id,
        student: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
        subject: expect.objectContaining({
          ref: 'PFE-2027-001',
          supervisor: { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
        }),
        start: iso(D, '09:00'),
        end: iso(D, '10:00'),
        room: { id: 'sal-c101', label: 'Salle C101' },
        jury: [
          { id: PRESIDENT, firstName: 'Lina', lastName: 'Boukhalfa', role: 'president' },
          { id: EXAMINER, firstName: 'Rayan', lastName: 'Yahiaoui', role: 'examiner' },
          { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis', role: 'supervisor' },
        ],
        myRole: null,
        decision: null,
        grade: null,
        remarks: 'Prévoir un vidéoprojecteur HDMI.',
      });
      const ref = res.body.ref as string;
      const saved = await prisma.soutenance.findUniqueOrThrow({
        where: { ref },
        include: { jury: true },
      });
      expect(saved).toMatchObject({
        affectationId: p1.id,
        roomId: 'sal-c101',
        statut: 'PROGRAMMEE',
        programmeeParId: ADMIN,
      });
      expect(saved.jury.map((m) => [m.role, m.teacherId]).sort()).toEqual([
        ['ENCADRANT', TEACHER],
        ['EXAMINATEUR', EXAMINER],
        ['PRESIDENT', PRESIDENT],
      ]);

      const journal = await journalSince(before);
      expect(journal.map((e) => [e.personId, e.categorie, e.action, e.objet, e.cote])).toEqual([
        [ADMIN, 'SOUTENANCE', 'Soutenance programmée', `PFE-2027-001 · ${STUDENT}`, 'PFE-2027-001'],
      ]);
      expect(journal[0]?.detail).toBe(`${ref} · ${readable(D)} à 09:00, Salle C101`);

      const notices = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
      expect(notices.map((n) => [n.personId, n.evenement])).toEqual([
        [STUDENT, 'SOUTENANCE_PROGRAMMEE'],
        [PRESIDENT, 'SOUTENANCE_PROGRAMMEE'],
        [EXAMINER, 'SOUTENANCE_PROGRAMMEE'],
        [TEACHER, 'SOUTENANCE_PROGRAMMEE'],
      ]);
      expect(notices[0]?.texte).toBe(
        `Votre soutenance est programmée : ${readable(D)} à 09:00, Salle C101.`,
      );
      expect(notices[1]?.texte).toBe(
        `Soutenance programmée : vous siégez comme président au jury de la soutenance ${ref} ` +
          `(sujet PFE-2027-001), ${readable(D)} à 09:00, Salle C101.`,
      );
      expect(notices[3]?.texte).toContain('vous siégez comme encadrant');
      expect(notices.map((n) => n.lien)).toEqual([
        '/pfe/etudiant/pfe',
        '/pfe/enseignant/jurys',
        '/pfe/enseignant/jurys',
        '/pfe/enseignant/jurys',
      ]);
      expectNoNames([
        ...journal.flatMap((e) => [e.objet, e.detail]),
        ...notices.map((n) => n.texte),
      ]);

      // Une seule soutenance par étudiant.
      const again = await post('/defenses', ADMIN, plan(p1.id, { start: '14:00' })).expect(409);
      expect(again.body.code).toBe('RESOURCE_CONFLICT');
      expect(again.body.message).toBe('1 point à régler avant de confirmer la soutenance.');
      expect(failed(again.body.detail.checks)).toEqual([
        {
          code: 'STUDENT',
          ok: false,
          message: `L'étudiant a déjà une soutenance programmée (${ref}).`,
          detail: { defenseRef: ref },
        },
      ]);
      expect(await prisma.soutenance.count()).toBe(1);
    });

    it('même salle, créneaux qui se chevauchent → 409 PFE_SCHEDULE_CONFLICT', async () => {
      const { p1, p2 } = await scenario();
      const first = await post('/defenses', ADMIN, plan(p1.id)).expect(201);
      const ref = first.body.ref as string;

      const res = await post('/defenses', ADMIN, planP2(p2.id, { start: '09:30' })).expect(409);

      expect(res.body.code).toBe('PFE_SCHEDULE_CONFLICT');
      expect(res.body.message).toBe('1 point à régler avant de confirmer la soutenance.');
      const message = `Salle C101 est occupée de 09:00 à 10:00 par la soutenance ${ref}.`;
      expect(failed(res.body.detail.checks)).toEqual([
        { code: 'ROOM', ok: false, message, detail: { field: 'roomId', defenseRef: ref } },
      ]);
      expect(res.body.detail.fields).toEqual([{ path: 'roomId', rule: 'ROOM', message }]);
      expect(res.body.detail.checks.map((c: CheckBody) => c.code)).toEqual([
        'PROJECT',
        'TIME_SLOT',
        'ROOM',
        'JURY',
        'JURY_MEMBERS',
        'STUDENT',
      ]);
      expect(await prisma.soutenance.count()).toBe(1);

      // Créneau voisin (10:00, après la fin de la première) : aucun chevauchement.
      await post('/defenses', ADMIN, planP2(p2.id, { start: '10:00' })).expect(201);
      expect(await prisma.soutenance.count({ where: { roomId: 'sal-c101' } })).toBe(2);
    });

    it('même membre de jury, créneaux qui se chevauchent → 409 PFE_SCHEDULE_CONFLICT', async () => {
      const { p1, p2, p3 } = await scenario();
      const first = await post('/defenses', ADMIN, plan(p1.id)).expect(201);
      const ref = first.body.ref as string;

      // L'examinatrice ens-0002 siège déjà de 09:00 à 10:00, dans une autre salle.
      const examiner = await post(
        '/defenses',
        ADMIN,
        planP2(p2.id, { start: '09:30', roomId: 'sal-c102', examinerId: EXAMINER }),
      ).expect(409);
      expect(examiner.body.code).toBe('PFE_SCHEDULE_CONFLICT');
      const message = `${EXAMINER} (examinateur) siège déjà au jury de la soutenance ${ref} sur ce créneau.`;
      expect(failed(examiner.body.detail.checks)).toEqual([
        {
          code: 'JURY_MEMBERS',
          ok: false,
          message,
          detail: { field: 'examinerId', teacherId: EXAMINER, defenseRef: ref },
        },
      ]);
      expect(examiner.body.detail.fields).toEqual([
        { path: 'examinerId', rule: 'JURY_MEMBERS', message },
      ]);

      // Même encadrant (ens-0010, sujet S1) : le conflit porte sur l'heure de début.
      const supervisor = await post(
        '/defenses',
        ADMIN,
        planP2(p3.id, { start: '09:30', roomId: 'sal-c102' }),
      ).expect(409);
      expect(supervisor.body.code).toBe('PFE_SCHEDULE_CONFLICT');
      expect(supervisor.body.detail.fields).toEqual([
        {
          path: 'start',
          rule: 'JURY_MEMBERS',
          message: `${TEACHER} (encadrant) siège déjà au jury de la soutenance ${ref} sur ce créneau.`,
        },
      ]);

      // Président de l'une, examinateur de l'autre : même conflit.
      const crossed = await post(
        '/defenses',
        ADMIN,
        planP2(p2.id, { start: '09:00', roomId: 'sal-c102', presidentId: EXAMINER }),
      ).expect(409);
      expect(crossed.body.detail.fields.map((f: { path: string }) => f.path)).toEqual([
        'presidentId',
      ]);
      expect(await prisma.soutenance.count()).toBe(1);
    });

    it('refuse un jury mal composé (422) : encadrant choisi, même personne, juré non autorisé, inconnu', async () => {
      const { p1 } = await scenario();
      const verify = async (data: Record<string, unknown>) =>
        failed(
          (await post('/defenses/verification', ADMIN, plan(p1.id, data)).expect(200)).body.checks,
        );

      expect(await verify({ presidentId: TEACHER })).toEqual([
        {
          code: 'JURY',
          ok: false,
          message: `Le président choisi (${TEACHER}) est l'encadrant, déjà troisième membre du jury : choisissez un autre président.`,
          detail: { field: 'presidentId', teacherId: TEACHER },
        },
      ]);
      expect(await verify({ examinerId: PRESIDENT })).toEqual([
        {
          code: 'JURY',
          ok: false,
          message: "Le président et l'examinateur doivent être deux enseignants différents.",
          detail: { field: 'examinerId' },
        },
      ]);
      expect(await verify({ presidentId: UNKNOWN_TEACHER })).toEqual([
        {
          code: 'JURY',
          ok: false,
          message: `Le président choisi (${UNKNOWN_TEACHER}) n'est pas un enseignant en activité du référentiel.`,
          detail: { field: 'presidentId', teacherId: UNKNOWN_TEACHER },
        },
      ]);

      // Éligibilité aux jurys (R14) : la scolarité retire ens-0002 ; sans ligne, éligible.
      await prisma.juryEligibilite.create({ data: { teacherId: EXAMINER, autorise: false } });
      const message = `L'examinateur choisi (${EXAMINER}) n'est pas autorisé à siéger aux jurys.`;
      expect(await verify({})).toEqual([
        { code: 'JURY', ok: false, message, detail: { field: 'examinerId', teacherId: EXAMINER } },
      ]);
      const refused = await post('/defenses', ADMIN, plan(p1.id)).expect(422);
      expect(refused.body).toEqual({
        code: 'VALIDATION_FAILED',
        message: '1 point à régler avant de confirmer la soutenance.',
        detail: { fields: [{ path: 'examinerId', rule: 'JURY', message }] },
      });
      expect(await prisma.soutenance.count()).toBe(0);

      await prisma.juryEligibilite.update({
        where: { teacherId: EXAMINER },
        data: { autorise: true },
      });
      const ok = await post('/defenses/verification', ADMIN, plan(p1.id)).expect(200);
      expect(ok.body.ok).toBe(true);
      expect(ok.body.checks.find((c: CheckBody) => c.code === 'JURY')).toEqual({
        code: 'JURY',
        ok: true,
        message: 'Jury de 3 enseignants avec un président.',
      });
    });

    it('refuse un dossier incomplet ou archivé (409 RESOURCE_CONFLICT)', async () => {
      const { s1, p1 } = await scenario();
      const incomplete = await assign(s1.id, 'etu-9001', false);
      await addDocuments(incomplete.id, ['AUTORISATION', 'MEMOIRE']);

      const verified = await post('/defenses/verification', ADMIN, plan(incomplete.id)).expect(200);
      expect(verified.body.ok).toBe(false);
      expect(failed(verified.body.checks)).toEqual([
        { code: 'PROJECT', ok: false, message: 'Pièce manquante : rapport de plagiat.' },
      ]);
      const refused = await post('/defenses', ADMIN, plan(incomplete.id)).expect(409);
      expect(refused.body.code).toBe('RESOURCE_CONFLICT');
      expect(failed(refused.body.detail.checks).map((c: CheckBody) => c.code)).toEqual(['PROJECT']);

      await prisma.affectation.update({ where: { id: p1.id }, data: { archiveLe: new Date() } });
      const archived = await post('/defenses/verification', ADMIN, plan(p1.id)).expect(200);
      expect(failed(archived.body.checks)).toEqual([
        { code: 'PROJECT', ok: false, message: 'Le dossier est archivé.' },
      ]);

      const unknown = await post('/defenses', ADMIN, plan(999_999)).expect(404);
      expect(unknown.body.message).toBe("Ce dossier n'existe pas.");
    });

    it("refuse un créneau hors des plages ou déjà passé (422) ; vérification d'un créneau valide", async () => {
      const { p1 } = await scenario();
      const ok = await post('/defenses/verification', ADMIN, plan(p1.id)).expect(200);
      expect(ok.body).toMatchObject({ ok: true, start: iso(D, '09:00'), end: iso(D, '10:00') });
      expect(ok.body.checks).toEqual([
        { code: 'PROJECT', ok: true, message: 'Les 3 pièces du dossier sont déposées.' },
        {
          code: 'TIME_SLOT',
          ok: true,
          message: 'Créneau 09:00 – 10:00 dans la plage 08:00 – 12:00.',
        },
        { code: 'ROOM', ok: true, message: 'Salle C101 libre de 09:00 à 10:00.' },
        { code: 'JURY', ok: true, message: 'Jury de 3 enseignants avec un président.' },
        {
          code: 'JURY_MEMBERS',
          ok: true,
          message: 'Les 3 membres du jury sont libres sur ce créneau.',
        },
        { code: 'STUDENT', ok: true, message: "L'étudiant n'a pas d'autre soutenance." },
      ]);

      for (const start of ['11:30', '12:30']) {
        const res = await post('/defenses/verification', ADMIN, plan(p1.id, { start })).expect(200);
        expect(failed(res.body.checks)).toEqual([
          expect.objectContaining({
            code: 'TIME_SLOT',
            message: expect.stringMatching(
              new RegExp(
                `^Aucune plage de soutenances ne couvre ${start} – .* le ${readable(D)}\\.$`,
              ),
            ),
            detail: { field: 'start' },
          }),
        ]);
      }

      const yesterday = addDays(today, -1);
      const past = await post('/defenses', ADMIN, plan(p1.id, { date: yesterday })).expect(422);
      expect(past.body.detail.fields).toEqual([
        {
          path: 'date',
          rule: 'TIME_SLOT',
          message: `Le créneau 09:00 – 10:00 du ${readable(yesterday)} est déjà passé.`,
        },
      ]);
      expect(await prisma.soutenance.count()).toBe(0);
    });

    it('refuse une salle fermée aux soutenances ou inconnue (422) ; P2 injoignable : salles déclarées ouvertes', async () => {
      const { p1 } = await scenario();
      await prisma.disponibiliteSalle.create({
        data: { roomId: 'sal-c102', disponible: false, remarque: 'En travaux' },
      });

      const closed = await post('/defenses', ADMIN, plan(p1.id, { roomId: 'sal-c102' })).expect(
        422,
      );
      expect(closed.body.detail.fields).toEqual([
        { path: 'roomId', rule: 'ROOM', message: "Salle C102 n'est pas disponible : En travaux." },
      ]);
      const unknown = await post(
        '/defenses/verification',
        ADMIN,
        plan(p1.id, { roomId: 'sal-z99' }),
      );
      expect(failed(unknown.body.checks)).toEqual([
        {
          code: 'ROOM',
          ok: false,
          message: "La salle sal-z99 n'est pas ouverte aux soutenances.",
          detail: { field: 'roomId' },
        },
      ]);

      // Référentiel injoignable : seules les salles déclarées ouvertes ; aucun nom, aucune erreur 500.
      referentiel.unavailable = true;
      const notDeclared = await post('/defenses', ADMIN, plan(p1.id)).expect(422);
      expect(notDeclared.body.detail.fields).toEqual([
        {
          path: 'roomId',
          rule: 'ROOM',
          message: "La salle sal-c101 n'est pas ouverte aux soutenances.",
        },
      ]);
      await prisma.disponibiliteSalle.create({ data: { roomId: 'sal-c101', disponible: true } });
      const res = await post('/defenses', ADMIN, plan(p1.id)).expect(201);
      expect(res.body).toMatchObject({
        room: { id: 'sal-c101', label: null },
        student: { id: STUDENT, firstName: null, lastName: null },
        jury: [
          { id: PRESIDENT, firstName: null, role: 'president' },
          { id: EXAMINER, firstName: null, role: 'examiner' },
          { id: TEACHER, firstName: null, role: 'supervisor' },
        ],
      });
      const notice = await prisma.notification.findFirstOrThrow({ where: { personId: STUDENT } });
      expect(notice.texte).toBe(
        `Votre soutenance est programmée : ${readable(D)} à 09:00, sal-c101.`,
      );
    });

    it('vérification : excludeRef ignore la soutenance déplacée ; autre dossier → 422 ; inconnue → 404', async () => {
      const { p1, p2 } = await scenario();
      const ref = (await post('/defenses', ADMIN, plan(p1.id)).expect(201)).body.ref as string;

      const moving = await post(`/defenses/verification?excludeRef=${ref}`, ADMIN, plan(p1.id));
      expect(moving.status).toBe(200);
      expect(moving.body.ok).toBe(true);

      const again = await post('/defenses/verification', ADMIN, plan(p1.id)).expect(200);
      expect(failed(again.body.checks).map((c: CheckBody) => c.code)).toEqual([
        'ROOM',
        'JURY_MEMBERS',
        'JURY_MEMBERS',
        'JURY_MEMBERS',
        'STUDENT',
      ]);

      const other = await post(`/defenses/verification?excludeRef=${ref}`, ADMIN, planP2(p2.id));
      expect(other.status).toBe(422);
      expect(other.body.detail.fields).toEqual([
        {
          path: 'query.excludeRef',
          rule: 'NOT_ALLOWED',
          message: `La soutenance ${ref} n'est pas celle de ce dossier.`,
        },
      ]);
      const unknown = await post('/defenses/verification?excludeRef=S-9999', ADMIN, plan(p1.id));
      expect(unknown.status).toBe(404);
      expect(unknown.body.message).toBe("Cette soutenance n'existe pas.");
    });

    it("sans campagne en cours → 404 ; dossier d'une campagne close → 409", async () => {
      const { current, p1 } = await scenario();
      await prisma.campagne.update({ where: { id: current.id }, data: { active: false } });
      const none = await post('/defenses', ADMIN, plan(p1.id)).expect(404);
      expect(none.body.code).toBe('RESOURCE_NOT_FOUND');
      await post('/defenses/verification', ADMIN, plan(p1.id)).expect(404);

      await campaign({ annee: '2027-2028' });
      const past = await post('/defenses', ADMIN, plan(p1.id)).expect(409);
      expect(past.body.code).toBe('RESOURCE_CONFLICT');
      expect(failed(past.body.detail.checks)).toEqual([
        {
          code: 'PROJECT',
          ok: false,
          message: 'Ce dossier appartient à une campagne terminée : il ne se programme plus.',
        },
      ]);
    });
  });

  // ------------------------------------------------------------------ Concurrence

  describe('programmations simultanées (verrou du planning)', () => {
    it('deux programmations dans la même salle au même moment → une seule réussit, l’autre 409', async () => {
      const { p1, p2 } = await scenario();

      const results = await Promise.all([
        post('/defenses', ADMIN, plan(p1.id)),
        post('/defenses', ADMIN, planP2(p2.id)),
      ]);

      expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
      const refused = results.find((res) => res.status === 409);
      expect(refused?.body.code).toBe('PFE_SCHEDULE_CONFLICT');
      expect(await prisma.soutenance.count()).toBe(1);
    });

    it('une programmation attend le verrou du planning, puis voit la soutenance concurrente → 409', async () => {
      const { p1, p2 } = await scenario();
      let locked!: () => void;
      const isLocked = new Promise<void>((resolve) => (locked = resolve));
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));

      // Une autre programmation tient le verrou du planning et écrit une soutenance en salle C101.
      const holder = prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(2002::int, 0)`;
          locked();
          await gate;
          await tx.soutenance.create({
            data: {
              ref: 'S-0900',
              affectationId: p1.id,
              roomId: 'sal-c101',
              debut: at(D, '09:00'),
              fin: at(D, '10:00'),
              programmeeParId: ADMIN,
            },
          });
        },
        { timeout: 30_000 },
      );
      await isLocked;

      let finished = false;
      const pending = post('/defenses', ADMIN, planP2(p2.id)).then((res) => {
        finished = true;
        return res;
      });
      // Bloquée par un verrou de PostgreSQL (et pas seulement lente) avant la libération.
      await waitForLockWait(prisma);
      expect(finished).toBe(false);

      release();
      await holder;
      const res = await pending;
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PFE_SCHEDULE_CONFLICT');
      expect(res.body.detail.fields).toEqual([
        {
          path: 'roomId',
          rule: 'ROOM',
          message: 'Salle C101 est occupée de 09:00 à 10:00 par la soutenance S-0900.',
        },
      ]);
      expect(await prisma.soutenance.count()).toBe(1);
    });
  });

  // ------------------------------------------------------------------ Déplacement, annulation

  describe('déplacement et annulation', () => {
    it('déplace la soutenance et change le jury ; le juré retiré est prévenu', async () => {
      const { p1, p2 } = await scenario();
      const ref = (await post('/defenses', ADMIN, plan(p1.id)).expect(201)).body.ref as string;
      await prisma.notification.deleteMany();
      const before = await maxJournalId();

      const res = await patch(`/defenses/${ref}`, ADMIN, {
        date: D2,
        start: '09:00',
        roomId: 'sal-c102',
        presidentId: PRESIDENT,
        examinerId: OTHER,
      }).expect(200);

      expect(res.body).toMatchObject({
        ref,
        start: iso(D2, '09:00'),
        end: iso(D2, '10:00'),
        room: { id: 'sal-c102', label: 'Salle C102' },
        jury: [
          { id: PRESIDENT, role: 'president' },
          { id: OTHER, role: 'examiner' },
          { id: TEACHER, role: 'supervisor' },
        ],
        remarks: null,
      });
      const journal = await journalSince(before);
      expect(journal.map((e) => [e.action, e.objet, e.detail])).toEqual([
        [
          'Soutenance modifiée',
          `PFE-2027-001 · ${STUDENT}`,
          `${ref} · ${readable(D)} à 09:00, Salle C101 devient ${readable(D2)} à 09:00, Salle C102`,
        ],
      ]);
      const notices = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
      expect(notices.map((n) => n.personId)).toEqual([
        STUDENT,
        PRESIDENT,
        OTHER,
        TEACHER,
        EXAMINER,
      ]);
      expect(notices[0]?.texte).toBe(
        `Votre soutenance est modifiée : ${readable(D2)} à 09:00, Salle C102.`,
      );
      expect(notices[4]?.texte).toBe(
        `Vous ne siégez plus au jury de la soutenance ${ref} (sujet PFE-2027-001).`,
      );
      expectNoNames([...journal.map((e) => e.detail), ...notices.map((n) => n.texte)]);

      // Sur son propre créneau : pas de conflit avec elle-même.
      await patch(`/defenses/${ref}`, ADMIN, {
        date: D2,
        start: '09:00',
        roomId: 'sal-c102',
        presidentId: PRESIDENT,
        examinerId: OTHER,
      }).expect(200);

      // Vers un créneau occupé : 409.
      await post(
        '/defenses',
        ADMIN,
        planP2(p2.id, { date: D2, start: '10:00', presidentId: EXAMINER }),
      ).expect(201);
      const conflict = await patch(`/defenses/${ref}`, ADMIN, {
        date: D2,
        start: '10:30',
        roomId: 'sal-c101',
        presidentId: PRESIDENT,
        examinerId: OTHER,
      }).expect(409);
      expect(conflict.body.code).toBe('PFE_SCHEDULE_CONFLICT');

      await patch('/defenses/S-9999', ADMIN, {
        date: D2,
        start: '09:00',
        roomId: 'sal-c102',
        presidentId: PRESIDENT,
        examinerId: OTHER,
      }).expect(404);

      await prisma.soutenance.update({ where: { ref }, data: { statut: 'RAPPORT_DEPOSE' } });
      const filed = await patch(`/defenses/${ref}`, ADMIN, {
        date: D2,
        start: '09:00',
        roomId: 'sal-c102',
        presidentId: PRESIDENT,
        examinerId: OTHER,
      }).expect(409);
      expect(filed.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message: 'Le rapport est déposé : la soutenance ne peut plus être modifiée.',
      });
    });

    it("annule une soutenance programmée ; l'affectation ne s'annule pas tant qu'elle existe (tâche 8)", async () => {
      const { p1, p2 } = await scenario();
      const ref = (await post('/defenses', ADMIN, plan(p1.id)).expect(201)).body.ref as string;

      const blocked = await post(`/assignments/${p1.id}/cancellation`, ADMIN, {
        reason: 'Erreur de saisie',
      }).expect(409);
      expect(blocked.body.message).toBe("La soutenance est programmée : annulez-la d'abord.");

      await prisma.notification.deleteMany();
      const before = await maxJournalId();
      const res = await post(`/defenses/${ref}/cancellation`, ADMIN, {
        reason: 'Jury indisponible',
      }).expect(204);
      expect(res.body).toEqual({});
      expect(await prisma.soutenance.count()).toBe(0);
      expect(await prisma.juryMembre.count()).toBe(0);

      const journal = await journalSince(before);
      expect(journal.map((e) => [e.categorie, e.action, e.objet, e.cote, e.detail])).toEqual([
        [
          'SOUTENANCE',
          'Soutenance annulée',
          `PFE-2027-001 · ${STUDENT}`,
          'PFE-2027-001',
          `${ref} · ${readable(D)} à 09:00, Salle C101 · Jury indisponible`,
        ],
      ]);
      const notices = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
      expect(notices.map((n) => n.personId)).toEqual([STUDENT, PRESIDENT, EXAMINER, TEACHER]);
      expect(notices[0]?.texte).toBe(
        `Votre soutenance du ${readable(D)} à 09:00, Salle C101 est annulée : Jury indisponible`,
      );
      expect(notices[1]?.texte).toBe(
        `La soutenance ${ref} (sujet PFE-2027-001) du ${readable(D)} à 09:00, Salle C101 est annulée : Jury indisponible`,
      );

      // Le créneau est libre de nouveau.
      await post('/defenses', ADMIN, planP2(p2.id)).expect(201);
      await post(`/defenses/${ref}/cancellation`, ADMIN, { reason: 'Jury indisponible' }).expect(
        404,
      );
    });

    it('une soutenance dont le rapport est déposé ne s’annule plus', async () => {
      const { p2 } = await scenario();
      await defenseRow(p2.id, 'S-0901', twoHoursAgo(), P2_JURY, { statut: 'RAPPORT_DEPOSE' });
      const res = await post('/defenses/S-0901/cancellation', ADMIN, {
        reason: 'Jury indisponible',
      }).expect(409);
      expect(res.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message: 'Le rapport est déposé : la soutenance ne peut plus être annulée.',
      });
    });
  });

  // ------------------------------------------------------------------ Rapport et archivage

  describe('rapport de soutenance et archivage', () => {
    it('fait déposer le rapport par le président, après la soutenance seulement', async () => {
      const { p1, p2 } = await scenario();
      await defenseRow(p2.id, 'S-0902', twoHoursAgo(), P2_JURY);
      const future = (await post('/defenses', ADMIN, plan(p1.id)).expect(201)).body.ref as string;
      await prisma.notification.deleteMany();

      const examiner = await report('S-0902', EXAMINER, { decision: 'passed' }).expect(403);
      expect(examiner.body).toEqual({
        code: 'PFE_NOT_IN_SCOPE',
        message: 'Seul le président du jury ou la scolarité dépose le rapport de soutenance.',
      });

      const before = await maxJournalId();
      const outsider = await report('S-0902', TEACHER, { decision: 'passed' }).expect(403);
      expect(outsider.body.code).toBe('PFE_NOT_IN_SCOPE');
      expect(
        (await journalSince(before)).map((e) => [e.personId, e.categorie, e.action, e.objet]),
      ).toEqual([[TEACHER, 'ACCES', 'Accès refusé', 'Soutenance S-0902']]);

      const early = await report(future, PRESIDENT, { decision: 'passed' }).expect(409);
      expect(early.body.code).toBe('RESOURCE_CONFLICT');
      expect(early.body.message).toBe(
        `Le rapport se dépose après la soutenance, prévue le ${readable(D)} à 09:00.`,
      );

      const notPdf = await report(
        'S-0902',
        PRESIDENT,
        { decision: 'passed' },
        Buffer.from('texte'),
      );
      expect(notPdf.status).toBe(422);
      expect(notPdf.body.detail.fields[0]).toMatchObject({ path: 'file', rule: 'FORMAT' });
      const noFile = await report('S-0902', PRESIDENT, { decision: 'passed' }, null).expect(422);
      expect(noFile.body.detail.fields[0]).toMatchObject({ path: 'file', rule: 'REQUIRED' });
      expect(await storedFiles()).toBe(0);

      const journalBefore = await maxJournalId();
      const res = await report('S-0902', PRESIDENT, {
        decision: 'passed-with-corrections',
        grade: '15,5',
      }).expect(201);
      expect(res.body).toMatchObject({
        ref: 'S-0902',
        status: 'report-filed',
        decision: 'passed-with-corrections',
        grade: 15.5,
        myRole: 'president',
      });
      const document = await prisma.document.findFirstOrThrow({
        where: { affectationId: p2.id, type: 'RAPPORT_SOUTENANCE' },
      });
      expect(document).toMatchObject({
        version: 1,
        nomFichier: 'PFE-2027-002_rapport-soutenance_v1.pdf',
        deposeParId: PRESIDENT,
        taille: PDF.length,
      });
      expect(await storedFiles()).toBe(1);
      const journal = await journalSince(journalBefore);
      expect(journal.map((e) => [e.categorie, e.action, e.objet, e.cote, e.detail])).toEqual([
        [
          'DOCUMENT',
          'Rapport de soutenance déposé',
          `PFE-2027-002 · ${STUDENT_2}`,
          'PFE-2027-002',
          'PFE-2027-002_rapport-soutenance_v1.pdf · admis avec corrections',
        ],
      ]);
      const notices = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
      expect(notices.map((n) => [n.personId, n.evenement, n.texte, n.lien])).toEqual([
        [
          STUDENT_2,
          'RAPPORT_DEPOSE',
          'Le rapport de votre soutenance est déposé.',
          '/pfe/etudiant/pfe',
        ],
        [
          HEAD,
          'RAPPORT_SUIVI',
          'Le rapport de la soutenance S-0902 (sujet PFE-2027-002) est déposé.',
          '/pfe/enseignant/encadres',
        ],
      ]);

      // La scolarité peut le remplacer : nouvelle version.
      const replaced = await report('S-0902', ADMIN, { decision: 'passed' }).expect(201);
      expect(replaced.body).toMatchObject({ decision: 'passed', grade: null, myRole: null });
      expect(
        await prisma.document.count({
          where: { affectationId: p2.id, type: 'RAPPORT_SOUTENANCE' },
        }),
      ).toBe(2);
      const last = await prisma.journalEntry.findFirstOrThrow({ orderBy: { id: 'desc' } });
      expect(last.action).toBe('Rapport de soutenance remplacé');

      await report('S-9999', ADMIN, { decision: 'passed' }).expect(404);
    });

    it('archive le dossier après le rapport seulement ; plus aucune pièce ni rapport ensuite', async () => {
      const { p2 } = await scenario();
      await defenseRow(p2.id, 'S-0903', twoHoursAgo(), P2_JURY);

      const early = await post('/defenses/S-0903/archive', ADMIN).expect(409);
      expect(early.body.message).toBe(
        "Le dossier ne peut être archivé qu'après le dépôt du rapport de soutenance.",
      );

      await report('S-0903', PRESIDENT, { decision: 'passed', grade: '16' }).expect(201);
      await prisma.notification.deleteMany();
      const before = await maxJournalId();
      const res = await post('/defenses/S-0903/archive', ADMIN).expect(200);
      expect(res.body).toMatchObject({ ref: 'S-0903', status: 'archived', grade: 16 });
      expect(
        (await prisma.affectation.findUniqueOrThrow({ where: { id: p2.id } })).archiveLe,
      ).not.toBeNull();
      expect((await journalSince(before)).map((e) => [e.categorie, e.action, e.objet])).toEqual([
        ['DOCUMENT', 'Dossier archivé', `PFE-2027-002 · ${STUDENT_2}`],
      ]);
      const notices = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
      expect(notices.map((n) => [n.personId, n.evenement, n.texte])).toEqual([
        [STUDENT_2, 'DOSSIER_ARCHIVE', 'Votre dossier de PFE est archivé.'],
        [
          HEAD,
          'DOSSIER_ARCHIVE',
          "Le dossier d'un étudiant de votre sujet PFE-2027-002 est archivé.",
        ],
      ]);

      const again = await post('/defenses/S-0903/archive', ADMIN).expect(409);
      expect(again.body.message).toBe('Le dossier est déjà archivé.');
      const lateReport = await report('S-0903', PRESIDENT, { decision: 'passed' }).expect(409);
      expect(lateReport.body.message).toBe('Le dossier est archivé.');
      const upload = await request(app.getHttpServer())
        .post(`${API}/projects/${p2.id}/documents`)
        .set(auth(STUDENT_2))
        .field('type', 'thesis')
        .attach('file', PDF, 'memoire.pdf')
        .expect(409);
      expect(upload.body.message).toContain('archivé');
      await post('/defenses/S-9999/archive', ADMIN).expect(404);
    });
  });

  describe("soutenance d'une campagne précédente (R37)", () => {
    it('reçoit son rapport (limite de taille de SA campagne) et s’archive après l’ouverture d’une nouvelle campagne', async () => {
      const { current, p2 } = await scenario();
      await defenseRow(p2.id, 'S-0907', twoHoursAgo(), P2_JURY);
      await prisma.campagne.update({ where: { id: current.id }, data: { active: false } });
      await campaign({ annee: '2027-2028', tailleMaxDocumentMo: 1 });
      /** 1,5 Mo : au-delà de la limite de la nouvelle campagne (1 Mo), sous celle du dossier (10 Mo). */
      const pdf = Buffer.concat([PDF, Buffer.alloc(1.5 * 1024 * 1024 - 2 * PDF.length, 0x20), PDF]);

      const filed = await report('S-0907', PRESIDENT, { decision: 'passed', grade: '14' }, pdf);
      expect(filed.status).toBe(201);
      expect(filed.body).toMatchObject({
        ref: 'S-0907',
        status: 'report-filed',
        decision: 'passed',
        grade: 14,
      });
      expect(await storedFiles()).toBe(1);

      const archived = await post('/defenses/S-0907/archive', ADMIN).expect(200);
      expect(archived.body).toMatchObject({ ref: 'S-0907', status: 'archived' });
      expect(
        (await prisma.affectation.findUniqueOrThrow({ where: { id: p2.id } })).archiveLe,
      ).not.toBeNull();
    });
  });

  // ------------------------------------------------------------------ Lecture

  describe('lecture', () => {
    it("détail : l'étudiant, son encadrant, les membres du jury et la scolarité ; sinon 404 journalisé", async () => {
      const { p2 } = await scenario();
      await defenseRow(p2.id, 'S-0904', at(D, '09:00'), P2_JURY);

      const getPeople = vi.spyOn(referentiel, 'getPeople');
      const own = await get('/defenses/S-0904', STUDENT_2).expect(200);
      expect(own.body).toMatchObject({
        ref: 'S-0904',
        projectId: p2.id,
        student: { id: STUDENT_2, firstName: 'Idir', lastName: 'Boukhalfa' },
        subject: { ref: 'PFE-2027-002' },
        myRole: null,
      });
      expect(
        getPeople.mock.calls.flatMap(([ids]) => ids).filter((id) => id.startsWith('etu-')),
      ).toEqual([]);

      for (const [personId, role] of [
        [HEAD, 'supervisor'],
        [PRESIDENT, 'president'],
        [EXAMINER, 'examiner'],
        [ADMIN, null],
      ] as const) {
        const res = await get('/defenses/S-0904', personId).expect(200);
        expect(res.body.myRole, personId).toBe(role);
      }

      const before = await maxJournalId();
      for (const personId of [STUDENT, TEACHER, OUTSIDER]) {
        const res = await get('/defenses/S-0904', personId);
        expect(res.status, personId).toBe(404);
        expect(res.body.message).toBe("Cette soutenance n'existe pas.");
      }
      expect(
        (await journalSince(before)).map((e) => [
          e.personId,
          e.categorie,
          e.action,
          e.objet,
          e.cote,
        ]),
      ).toEqual(
        [STUDENT, TEACHER, OUTSIDER].map((id) => [
          id,
          'ACCES',
          'Accès refusé',
          'Soutenance S-0904',
          'PFE-2027-002',
        ]),
      );
      await get('/defenses/S-9999', ADMIN).expect(404);
    });

    it('planning : par défaut le prochain jour de soutenances, sinon le jour demandé', async () => {
      expect((await get('/defenses', ADMIN).expect(200)).body).toEqual({
        date: today,
        defenses: [],
      });

      const { p1, p2, p3 } = await scenario();
      await defenseRow(p3.id, 'S-0905', at(addDays(today, -3), '09:00'), {
        president: OTHER,
        examiner: OUTSIDER,
        supervisor: TEACHER,
      });
      await post('/defenses', ADMIN, plan(p1.id, { start: '10:00' })).expect(201);
      await post('/defenses', ADMIN, planP2(p2.id, { roomId: 'sal-c102' })).expect(201);

      const next = await get('/defenses', ADMIN).expect(200);
      expect(next.body.date).toBe(D);
      expect(next.body.defenses.map((d: { projectId: number }) => d.projectId)).toEqual([
        p2.id,
        p1.id,
      ]);
      expect(next.body.defenses[0]).toMatchObject({
        student: { id: STUDENT_2, firstName: 'Idir' },
        room: { id: 'sal-c102', label: 'Salle C102' },
      });

      expect((await get(`/defenses?date=${D2}`, ADMIN).expect(200)).body).toEqual({
        date: D2,
        defenses: [],
      });
    });

    it('disponibilités : créneaux libres, salles ouvertes, jurés autorisés et planning du jour', async () => {
      const { p1 } = await scenario();
      await prisma.disponibiliteSalle.create({ data: { roomId: 'sal-c102', disponible: false } });
      await prisma.juryEligibilite.create({ data: { teacherId: EXAMINER, autorise: false } });
      await prisma.juryEligibilite.create({ data: { teacherId: OTHER, autorise: true } });
      const ref = (
        await post('/defenses', ADMIN, plan(p1.id, { examinerId: OUTSIDER })).expect(201)
      ).body.ref as string;

      const res = await get(`/defenses/availability?date=${D}`, ADMIN).expect(200);

      const morning = ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00'];
      const afternoon = ['14:00', '14:30', '15:00', '15:30', '16:00'];
      const end = (start: string) =>
        `${String(Number(start.slice(0, 2)) + 1).padStart(2, '0')}${start.slice(2)}`;
      expect(res.body.slots).toEqual(
        [...morning, ...afternoon].map((start) => ({
          start,
          end: end(start),
          free: !['08:30', '09:00', '09:30'].includes(start),
        })),
      );
      expect(res.body.rooms).toEqual([
        {
          roomId: 'sal-c101',
          label: 'Salle C101',
          capacity: 30,
          available: true,
          equipment: null,
          remark: null,
        },
      ]);
      expect(res.body.jurors).toEqual([
        { id: PRESIDENT, firstName: 'Lina', lastName: 'Boukhalfa' },
        { id: OUTSIDER, firstName: 'Yasmine', lastName: 'Cherif' },
        { id: OTHER, firstName: 'Amina', lastName: 'Ferhat' },
        { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
        { id: HEAD, firstName: 'Idir', lastName: 'Saidi' },
      ]);
      expect(res.body.planning).toMatchObject({ date: D, defenses: [{ ref }] });

      // Référentiel injoignable : enseignants déclarés autorisés et salles déclarées ouvertes, sans nom.
      referentiel.unavailable = true;
      const down = await get(`/defenses/availability?date=${D}`, ADMIN).expect(200);
      expect(down.body.jurors).toEqual([{ id: OTHER, firstName: null, lastName: null }]);
      expect(down.body.rooms).toEqual([]);
    });

    it("mes jurys : les soutenances de la campagne en cours où l'enseignant siège, avec son rôle", async () => {
      const { p1, p2 } = await scenario();
      const r1 = (await post('/defenses', ADMIN, plan(p1.id, { start: '10:00' })).expect(201)).body
        .ref as string;
      const r2 = (
        await post('/defenses', ADMIN, plan(p2.id, { roomId: 'sal-c102', start: '08:00' })).expect(
          201,
        )
      ).body.ref as string;
      // Soutenance d'une campagne précédente : hors de la liste.
      const old = await campaign({ annee: '2025-2026', active: false });
      const oldSubject = await subject(old.id, 'PFE-2026-001', HEAD);
      const oldProject = await assign(oldSubject.id, 'etu-9002');
      await defenseRow(oldProject.id, 'S-0906', at(addDays(today, -300), '09:00'), {
        president: PRESIDENT,
        examiner: OTHER,
        supervisor: HEAD,
      });

      const president = await get('/juries/mine', PRESIDENT).expect(200);
      expect(
        president.body.data.map((d: { ref: string; myRole: string }) => [d.ref, d.myRole]),
      ).toEqual([
        [r2, 'president'],
        [r1, 'president'],
      ]);
      const head = await get('/juries/mine', HEAD).expect(200);
      expect(head.body.data.map((d: { ref: string; myRole: string }) => [d.ref, d.myRole])).toEqual(
        [[r2, 'supervisor']],
      );
      expect((await get('/juries/mine', OUTSIDER).expect(200)).body).toEqual({ data: [] });
    });
  });
});
