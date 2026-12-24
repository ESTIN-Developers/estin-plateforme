import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';
import {
  ALWAYS_SENT_EVENTS,
  NOTIFICATION_SETTING_EVENTS,
  type NotificationEvent,
} from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Avis et réglages des avis (anciens code:apps/api/src/core/notification/notification.service.ts :
 * `lister`, `nonLues`, `marquerLues` ; code:apps/api/src/core/mail/reglages-courriel.service.ts :
 * `lire`, `enregistrer` ; e2e code:apps/api/test/courriel.e2e-spec.ts), sur une vraie base (base
 * jetable), à travers l'API du module.
 *
 * Portée : chacun ne lit et ne marque que ses propres avis (identité du jeton) ; l'avis d'un autre
 * est introuvable (404). Les réglages (une seule ligne, id = 1) choisissent les événements qui
 * donnent lieu à un avis : sans courriel dans le module, un événement désactivé ne crée plus d'avis.
 */

const API = '/api/v1/pfe';
const ADMIN = 'adm-0001';
const TEACHER = 'ens-0010';
const STUDENT = 'etu-0083';
const OTHER_STUDENT = 'etu-0001';

describe('avis et réglages des avis (base réelle)', () => {
  let db: PfeTestDatabase;
  let app: INestApplication;
  let prisma: PfePrismaService;
  let tokenFor: (personId: string) => string;
  const previousUrl = process.env['PFE_DATABASE_URL'];

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    db.migrate();
    process.env['PFE_DATABASE_URL'] = db.url;
    ({ app, prisma, tokenFor } = await createPfeTestApp());
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      if (previousUrl === undefined) delete process.env['PFE_DATABASE_URL'];
      else process.env['PFE_DATABASE_URL'] = previousUrl;
      await db?.drop();
    }
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany();
    await prisma.reglagesNotification.deleteMany();
  });

  const call = (method: 'get' | 'post' | 'put', path: string, personId: string, body?: object) => {
    const req = request(app.getHttpServer())
      [method](`${API}${path}`)
      .set({ Authorization: `Bearer ${tokenFor(personId)}` });
    return body ? req.send(body) : req;
  };

  const notice = (
    personId: string,
    createdAt: string,
    data: { evenement?: NotificationEvent; texte?: string; lien?: string; lue?: boolean } = {},
  ) =>
    prisma.notification.create({
      data: {
        personId,
        evenement: data.evenement ?? 'SUJET_DECISION',
        texte: data.texte ?? `Avis du ${createdAt}`,
        lien: data.lien ?? null,
        lue: data.lue ?? false,
        createdAt: new Date(createdAt),
      },
    });

  const unread = (personId: string) =>
    prisma.notification.count({ where: { personId, lue: false } });

  const lastJournalId = async () =>
    (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;
  const journalSince = (mark: number) =>
    prisma.journalEntry.findMany({ where: { id: { gt: mark } }, orderBy: { id: 'asc' } });

  // ---------------------------------------------------------------- Liste

  describe('liste des avis', () => {
    it('un utilisateur ne lit que ses avis, les plus récents en premier', async () => {
      const first = await notice(STUDENT, '2026-12-01T08:00:00.000Z', {
        evenement: 'CANDIDATURE_DECISION',
        texte: 'Votre candidature au sujet PFE-2027-001 est acceptée.',
        lien: '/pfe/etudiant/candidatures',
        lue: true,
      });
      const latest = await notice(STUDENT, '2026-12-03T08:00:00.000Z', {
        evenement: 'SOUTENANCE_PROGRAMMEE',
        texte: 'Votre soutenance est programmée : 15 juin 2027 à 09:00, salle C101.',
        lien: '/pfe/etudiant/pfe',
      });
      // Écrit après, mais daté avant : l'ordre suit la date de l'avis.
      const middle = await notice(STUDENT, '2026-12-02T08:00:00.000Z', {
        evenement: 'AFFECTATION_ANNULEE',
        texte: 'La scolarité a annulé votre affectation au sujet PFE-2027-001 : motif.',
      });
      await notice(OTHER_STUDENT, '2026-12-04T08:00:00.000Z');
      await notice(TEACHER, '2026-12-04T08:00:00.000Z');

      const res = await call('get', '/notifications', STUDENT).expect(200);
      expect(res.body).toEqual({
        data: [
          {
            id: latest.id,
            event: 'SOUTENANCE_PROGRAMMEE',
            message: 'Votre soutenance est programmée : 15 juin 2027 à 09:00, salle C101.',
            link: '/pfe/etudiant/pfe',
            createdAt: '2026-12-03T08:00:00.000Z',
            read: false,
          },
          {
            id: middle.id,
            event: 'AFFECTATION_ANNULEE',
            message: 'La scolarité a annulé votre affectation au sujet PFE-2027-001 : motif.',
            link: null,
            createdAt: '2026-12-02T08:00:00.000Z',
            read: false,
          },
          {
            id: first.id,
            event: 'CANDIDATURE_DECISION',
            message: 'Votre candidature au sujet PFE-2027-001 est acceptée.',
            link: '/pfe/etudiant/candidatures',
            createdAt: '2026-12-01T08:00:00.000Z',
            read: true,
          },
        ],
        pagination: { page: 1, pageSize: 25, totalItems: 3, totalPages: 1 },
      });

      const teacher = await call('get', '/notifications', TEACHER).expect(200);
      expect(teacher.body.pagination.totalItems).toBe(1);
    });

    it('le personnel administratif (adm-…) lit aussi ses avis ; aucun avis → liste vide', async () => {
      await notice(ADMIN, '2026-12-01T08:00:00.000Z', { evenement: 'DOSSIER_COMPLET' });
      const res = await call('get', '/notifications', ADMIN).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].event).toBe('DOSSIER_COMPLET');

      const none = await call('get', '/notifications', TEACHER).expect(200);
      expect(none.body).toEqual({
        data: [],
        pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 0 },
      });
    });

    it('pagination : page et nombre par page ; à date égale, le plus récent écrit en premier', async () => {
      const a = await notice(STUDENT, '2026-12-01T08:00:00.000Z');
      const b = await notice(STUDENT, '2026-12-01T08:00:00.000Z');
      const c = await notice(STUDENT, '2026-12-01T08:00:00.000Z');

      const first = await call('get', '/notifications?pageSize=2', STUDENT).expect(200);
      expect(first.body.data.map((n: { id: number }) => n.id)).toEqual([c.id, b.id]);
      expect(first.body.pagination).toEqual({
        page: 1,
        pageSize: 2,
        totalItems: 3,
        totalPages: 2,
      });

      const second = await call('get', '/notifications?page=2&pageSize=2', STUDENT).expect(200);
      expect(second.body.data.map((n: { id: number }) => n.id)).toEqual([a.id]);
    });
  });

  // ---------------------------------------------------------------- Lecture

  describe('marquer comme lus', () => {
    it('tous ses avis, et seulement les siens ; le compteur du menu tombe à 0', async () => {
      await notice(STUDENT, '2026-12-01T08:00:00.000Z');
      await notice(STUDENT, '2026-12-02T08:00:00.000Z', { lue: true });
      await notice(STUDENT, '2026-12-03T08:00:00.000Z');
      await notice(TEACHER, '2026-12-03T08:00:00.000Z');
      expect((await call('get', '/dashboard/counters', STUDENT).expect(200)).body).toEqual({
        notifications: 2,
      });

      const res = await call('post', '/notifications/read', STUDENT).expect(204);
      expect(res.text).toBe('');
      expect(await unread(STUDENT)).toBe(0);
      expect(await unread(TEACHER)).toBe(1);
      expect((await call('get', '/dashboard/counters', STUDENT).expect(200)).body).toEqual({
        notifications: 0,
      });

      // Rien à marquer : toujours 204
      await call('post', '/notifications/read', STUDENT).expect(204);
    });

    it('un avis : le sien → 204, lu ; les autres restent non lus ; déjà lu → 204', async () => {
      const target = await notice(STUDENT, '2026-12-01T08:00:00.000Z');
      const other = await notice(STUDENT, '2026-12-02T08:00:00.000Z');

      await call('post', `/notifications/${target.id}/read`, STUDENT).expect(204);
      expect(await prisma.notification.findUnique({ where: { id: target.id } })).toMatchObject({
        lue: true,
      });
      expect(await prisma.notification.findUnique({ where: { id: other.id } })).toMatchObject({
        lue: false,
      });

      await call('post', `/notifications/${target.id}/read`, STUDENT).expect(204);
    });

    it("l'avis d'un autre utilisateur → 404, il reste non lu", async () => {
      const teachers = await notice(TEACHER, '2026-12-01T08:00:00.000Z');

      const res = await call('post', `/notifications/${teachers.id}/read`, STUDENT).expect(404);
      expect(res.body).toMatchObject({
        code: 'RESOURCE_NOT_FOUND',
        message: "Cet avis n'existe pas.",
      });
      expect(await unread(TEACHER)).toBe(1);

      // Même un administrateur ne marque pas les avis des autres
      await call('post', `/notifications/${teachers.id}/read`, ADMIN).expect(404);
      expect(await unread(TEACHER)).toBe(1);
    });

    it('avis inconnu → 404', async () => {
      const res = await call('post', '/notifications/2147483647/read', STUDENT).expect(404);
      expect(res.body.code).toBe('RESOURCE_NOT_FOUND');
    });
  });

  // ---------------------------------------------------------------- Réglages

  describe('réglages des avis', () => {
    const settingsOf = (body: { events: { key: string; enabled: boolean }[] }) =>
      Object.fromEntries(body.events.map(({ key, enabled }) => [key, enabled]));

    it('par défaut : les 13 événements réglables, dans l’ordre, chacun donne lieu à un avis', async () => {
      const res = await call('get', '/notifications/settings', ADMIN).expect(200);
      expect(res.body).toEqual({
        events: NOTIFICATION_SETTING_EVENTS.map((key) => ({ key, enabled: true })),
      });
      expect(res.body.events.map((e: { key: string }) => e.key)).toEqual([
        'SUJET_DECISION',
        'CANDIDATURE_NOUVELLE',
        'SUJET_A_VERIFIER',
        'CANDIDATURE_DECISION',
        'CANDIDATURE_RETIREE',
        'AFFECTATION_ANNULEE',
        'AUTORISATION_DEPOSEE',
        'PIECE_DEPOSEE',
        'DOSSIER_COMPLET',
        'SOUTENANCE_PROGRAMMEE',
        'RAPPORT_DEPOSE',
        'RAPPORT_SUIVI',
        'DOSSIER_ARCHIVE',
      ]);
    });

    it('enregistre les choix, les journalise et ne touche pas aux autres événements', async () => {
      const mark = await lastJournalId();
      const res = await call('put', '/notifications/settings', ADMIN, {
        events: [
          { key: 'PIECE_DEPOSEE', enabled: false },
          { key: 'AUTORISATION_DEPOSEE', enabled: false },
          { key: 'SUJET_DECISION', enabled: true },
        ],
      }).expect(200);
      expect(settingsOf(res.body)).toEqual({
        ...Object.fromEntries(NOTIFICATION_SETTING_EVENTS.map((key) => [key, true])),
        PIECE_DEPOSEE: false,
        AUTORISATION_DEPOSEE: false,
      });
      expect((await call('get', '/notifications/settings', ADMIN).expect(200)).body).toEqual(
        res.body,
      );

      expect(await journalSince(mark)).toEqual([
        expect.objectContaining({
          personId: ADMIN,
          categorie: 'PARAMETRE',
          action: 'Réglages des avis modifiés',
          objet: 'Avis',
          cote: null,
          detail: '11 événements sur 13 donnent lieu à un avis',
        }),
      ]);

      // Second enregistrement : fusionné avec le premier, sur la même ligne (id = 1)
      const next = await call('put', '/notifications/settings', ADMIN, {
        events: [
          { key: 'AUTORISATION_DEPOSEE', enabled: true },
          { key: 'DOSSIER_ARCHIVE', enabled: false },
          { key: 'DOSSIER_ARCHIVE', enabled: true },
          { key: 'SUJET_DECISION', enabled: false },
        ],
      }).expect(200);
      expect(settingsOf(next.body)).toMatchObject({
        PIECE_DEPOSEE: false,
        AUTORISATION_DEPOSEE: true,
        DOSSIER_ARCHIVE: true,
        SUJET_DECISION: false,
      });
      expect(await prisma.reglagesNotification.findMany()).toEqual([
        expect.objectContaining({
          id: 1,
          evenements: {
            PIECE_DEPOSEE: false,
            AUTORISATION_DEPOSEE: true,
            SUJET_DECISION: false,
            DOSSIER_ARCHIVE: true,
          },
        }),
      ]);
      expect((await journalSince(mark)).map((entry) => entry.detail)).toEqual([
        '11 événements sur 13 donnent lieu à un avis',
        '11 événements sur 13 donnent lieu à un avis',
      ]);
    });

    it('liste vide : rien ne change, l’enregistrement est journalisé', async () => {
      const mark = await lastJournalId();
      const res = await call('put', '/notifications/settings', ADMIN, { events: [] }).expect(200);
      expect(res.body.events.every((e: { enabled: boolean }) => e.enabled)).toBe(true);
      expect((await journalSince(mark)).map((entry) => entry.detail)).toEqual([
        '13 événements sur 13 donnent lieu à un avis',
      ]);
    });

    it('événement inconnu ou non réglable (RAPPEL_PIECE) → 422 : rien n’est enregistré ni journalisé', async () => {
      const mark = await lastJournalId();
      const res = await call('put', '/notifications/settings', ADMIN, {
        events: [
          { key: 'PIECE_DEPOSEE', enabled: false },
          { key: 'INCONNU', enabled: true },
          { key: 'RAPPEL_PIECE', enabled: false },
        ],
      }).expect(422);
      expect(res.body.detail.fields).toEqual([
        {
          path: 'events[1].key',
          rule: 'NOT_ALLOWED',
          message: "Cet événement n'existe pas dans les réglages des avis.",
        },
        {
          path: 'events[2].key',
          rule: 'NOT_ALLOWED',
          message: "Cet événement n'existe pas dans les réglages des avis.",
        },
      ]);
      expect(await prisma.reglagesNotification.count()).toBe(0);
      expect(await journalSince(mark)).toEqual([]);
    });

    it('réglage enregistré illisible : valeur par défaut, clés inconnues ignorées', async () => {
      await prisma.reglagesNotification.create({
        data: {
          id: 1,
          evenements: {
            SUJET_DECISION: 'non',
            AUTORISATION_DEPOSEE: false,
            RAPPEL_PIECE: false,
            AUTRE: false,
          },
        },
      });
      const res = await call('get', '/notifications/settings', ADMIN).expect(200);
      expect(res.body.events).toHaveLength(13);
      expect(settingsOf(res.body)).toMatchObject({
        SUJET_DECISION: true,
        AUTORISATION_DEPOSEE: false,
      });
      // Rappel de pièce (R39) : ni réglable ni affiché, même enregistré
      expect(settingsOf(res.body)).not.toHaveProperty('RAPPEL_PIECE');
      expect(settingsOf(res.body)).not.toHaveProperty('AUTRE');
    });

    it('deux enregistrements simultanés : aucun choix perdu', async () => {
      await Promise.all([
        call('put', '/notifications/settings', ADMIN, {
          events: [{ key: 'PIECE_DEPOSEE', enabled: false }],
        }).expect(200),
        call('put', '/notifications/settings', ADMIN, {
          events: [{ key: 'RAPPORT_SUIVI', enabled: false }],
        }).expect(200),
      ]);
      const res = await call('get', '/notifications/settings', ADMIN).expect(200);
      expect(settingsOf(res.body)).toMatchObject({ PIECE_DEPOSEE: false, RAPPORT_SUIVI: false });
    });
  });

  // ---------------------------------------------------------------- Effet des réglages

  describe('effet des réglages sur les avis déposés', () => {
    it('un événement désactivé ne donne plus lieu à un avis ; les autres, si', async () => {
      await call('put', '/notifications/settings', ADMIN, {
        events: [{ key: 'PIECE_DEPOSEE', enabled: false }],
      }).expect(200);

      const notifications = app.get(NotificationsService);
      await prisma.$transaction(async (tx) => {
        await notifications.send(
          [
            {
              personId: TEACHER,
              event: 'PIECE_DEPOSEE',
              text: 'Un étudiant de votre sujet PFE-2027-001 a déposé son mémoire.',
            },
            {
              personId: STUDENT,
              event: 'RAPPEL_PIECE',
              text: 'La scolarité attend votre mémoire.',
              link: '/pfe/etudiant/pfe',
            },
          ],
          tx,
        );
      });

      expect(
        await prisma.notification.findMany({
          select: { personId: true, evenement: true, texte: true, lien: true, lue: true },
        }),
      ).toEqual([
        {
          personId: STUDENT,
          evenement: 'RAPPEL_PIECE',
          texte: 'La scolarité attend votre mémoire.',
          lien: '/pfe/etudiant/pfe',
          lue: false,
        },
      ]);
    });

    it('rappel de pièce (R39) : toujours déposé, même tout désactivé et RAPPEL_PIECE enregistré', async () => {
      await prisma.reglagesNotification.create({
        data: {
          id: 1,
          evenements: {
            ...Object.fromEntries(NOTIFICATION_SETTING_EVENTS.map((key) => [key, false])),
            RAPPEL_PIECE: false,
          },
        },
      });
      const notifications = app.get(NotificationsService);
      await notifications.send([
        { personId: TEACHER, event: 'PIECE_DEPOSEE', text: 'Pièce déposée.' },
        { personId: STUDENT, event: 'RAPPEL_PIECE', text: 'La scolarité attend votre mémoire.' },
      ]);
      expect(
        await prisma.notification.findMany({ select: { personId: true, evenement: true } }),
      ).toEqual([{ personId: STUDENT, evenement: 'RAPPEL_PIECE' }]);
    });

    it('sans réglage enregistré : chaque événement donne lieu à un avis', async () => {
      const notifications = app.get(NotificationsService);
      await notifications.send(
        [...NOTIFICATION_SETTING_EVENTS, ...ALWAYS_SENT_EVENTS].map((event) => ({
          personId: STUDENT,
          event,
          text: event,
        })),
      );
      expect(await prisma.notification.count({ where: { personId: STUDENT } })).toBe(14);
    });
  });
});
