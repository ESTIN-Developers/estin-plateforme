import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDay, localInstant, localTime, pfeTimeZone } from '../common/dates.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { CategorieJournal } from '../generated/prisma/client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Journal des opérations (ancien code:apps/api/src/core/journal/journal.service.ts : `lister`,
 * `exporterCsv`, `filtre` ; e2e code:apps/api/test/parcours.e2e-spec.ts « Journal »), sur une vraie
 * base (base jetable), à travers l'API du module. Le journal n'accepte que des ajouts (déclencheur,
 * schema.db.spec.ts) : les opérations sont posées une fois pour tout le fichier, aucun test n'en écrit.
 *
 * Auteurs : identifiants du référentiel, noms lus à l'affichage ; `adm-…` (personnel administratif,
 * inconnu du référentiel), auteur inconnu, référentiel injoignable (Review Focus 2) → l'identifiant
 * avec des noms `null`, jamais d'erreur ; opération automatique → `person: null`.
 */

const API = '/api/v1/pfe/activity-log';
const ADMIN = 'adm-0001';
const TEACHER = 'ens-0010';
const HEAD = 'ens-0009';
const STUDENT = 'etu-0083';
const UNKNOWN_TEACHER = 'ens-9999';

const timeZone = pfeTimeZone();
const CSV_HEADER = '"Date";"Auteur";"Profil";"Opération";"Objet";"Détail"';

type Seed = {
  key: string;
  createdAt: Date;
  personId: string | null;
  categorie: CategorieJournal;
  action: string;
  objet: string;
  cote?: string;
  detail?: string;
};

/**
 * Opérations posées, dans l'ordre d'écriture. E1 et E2 encadrent minuit (heure de l'établissement)
 * du 1er décembre ; E6, écrite en dernier, est datée avant E3 : l'ordre suit la date.
 */
const SEEDS: Seed[] = [
  {
    key: 'E1',
    createdAt: localInstant('2026-11-30', '23:30', timeZone),
    personId: TEACHER,
    categorie: 'SUJET',
    action: 'Sujet soumis',
    objet: 'PFE-2027-001',
    cote: 'PFE-2027-001',
  },
  {
    key: 'E2',
    createdAt: localInstant('2026-12-01', '00:30', timeZone),
    personId: ADMIN,
    categorie: 'SUJET',
    action: 'Sujet validé',
    objet: 'PFE-2027-001',
    cote: 'PFE-2027-001',
    detail: 'Domaine vérifié',
  },
  {
    key: 'E3',
    createdAt: new Date('2026-12-05T09:00:00.000Z'),
    personId: null,
    categorie: 'SOUTENANCE',
    action: 'Rappel envoyé',
    objet: 'S-0001',
    detail: 'Pièce manquante : mémoire',
  },
  {
    key: 'E4',
    createdAt: new Date('2026-12-10T10:00:00.000Z'),
    personId: STUDENT,
    categorie: 'DOCUMENT',
    action: 'Mémoire déposé',
    objet: `PFE-2027-001 · ${STUDENT}`,
    cote: 'PFE-2027-001',
    detail: 'Version 2 · plagiat 12 %',
  },
  {
    key: 'E5',
    createdAt: new Date('2026-12-12T10:00:00.000Z'),
    personId: UNKNOWN_TEACHER,
    categorie: 'SOUTENANCE',
    action: 'Soutenance programmée',
    objet: 'PFE-2027-002 · etu-0001',
    cote: 'PFE-2027-002',
    detail: 'S-0002 · 15 juin 2027',
  },
  {
    key: 'E6',
    createdAt: new Date('2026-12-03T08:00:00.000Z'),
    personId: HEAD,
    categorie: 'ACCES',
    action: 'Accès refusé',
    objet: 'Pièce 4',
    detail: '=HYPERLINK("x")',
  },
];

describe('journal des opérations (base réelle)', () => {
  let db: PfeTestDatabase;
  let app: INestApplication;
  let prisma: PfePrismaService;
  let tokenFor: (personId: string) => string;
  const referentiel = new FakeReferentiel();
  const previousUrl = process.env['PFE_DATABASE_URL'];
  /** Identifiant en base de chaque opération posée (E1…E6). */
  const ids: Record<string, number> = {};

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    db.migrate();
    process.env['PFE_DATABASE_URL'] = db.url;
    ({ app, prisma, tokenFor } = await createPfeTestApp({ referentiel }));
    for (const { key, cote, detail, ...data } of SEEDS) {
      const created = await prisma.journalEntry.create({
        data: { ...data, cote: cote ?? null, detail: detail ?? null },
      });
      ids[key] = created.id;
    }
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

  beforeEach(() => {
    referentiel.people.clear();
    referentiel.unavailable = false;
    referentiel.addPeople(
      { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis', email: null },
      { id: HEAD, firstName: 'Idir', lastName: 'Saïdi', email: null },
      { id: STUDENT, firstName: 'Karim', lastName: 'Ouali', email: null },
      // Semé, mais `adm-…` n'est jamais résolu (P2 n'expose pas le personnel administratif).
      { id: ADMIN, firstName: 'Farida', lastName: 'Mansouri', email: null },
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const get = (path: string, personId = ADMIN) =>
    request(app.getHttpServer())
      .get(`${API}${path}`)
      .set({ Authorization: `Bearer ${tokenFor(personId)}` });

  /** Clés (E1…E6) des opérations d'une page, dans l'ordre reçu. */
  const keysOf = (body: { data: { id: number }[] }) =>
    body.data.map(({ id }) => Object.keys(ids).find((key) => ids[key] === id));

  const seed = (key: string): Seed => {
    const found = SEEDS.find((entry) => entry.key === key);
    if (!found) throw new Error(`Opération ${key} non posée.`);
    return found;
  };
  const view = (
    key: string,
    person: { id: string; firstName: string | null; lastName: string | null } | null,
  ) => {
    const entry = seed(key);
    return {
      id: ids[key],
      category: {
        SUJET: 'subject',
        SOUTENANCE: 'defense',
        DOCUMENT: 'document',
        ACCES: 'access',
      }[entry.categorie as string],
      action: entry.action,
      at: entry.createdAt.toISOString(),
      person,
      target: entry.objet,
      detail: entry.detail ?? null,
    };
  };
  /** Auteur que le référentiel ne nomme pas : son identifiant, noms `null`. */
  const unnamed = (id: string) => ({ id, firstName: null, lastName: null });

  // ---------------------------------------------------------------- Liste

  describe('liste', () => {
    it('les plus récentes en premier (date de l’opération), auteurs nommés par le référentiel', async () => {
      const res = await get('').expect(200);
      expect(res.body).toEqual({
        data: [
          // Auteur inconnu du référentiel : son identifiant, noms null.
          view('E5', unnamed(UNKNOWN_TEACHER)),
          view('E4', { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' }),
          // Opération automatique : aucun auteur.
          view('E3', null),
          view('E6', { id: HEAD, firstName: 'Idir', lastName: 'Saïdi' }),
          // Personnel administratif, jamais résolu : son identifiant, noms null.
          view('E2', unnamed(ADMIN)),
          view('E1', { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' }),
        ],
        pagination: { page: 1, pageSize: 25, totalItems: 6, totalPages: 1 },
      });
    });

    /** Auteurs de la page reçue, sans P2 : l'identifiant de chacun, `null` pour E3 (automatique). */
    const unnamedAuthors = [UNKNOWN_TEACHER, STUDENT, null, HEAD, ADMIN, TEACHER].map((id) =>
      id === null ? null : unnamed(id),
    );

    it("P2 injoignable : le journal s'affiche, auteurs désignés par leur identifiant", async () => {
      referentiel.unavailable = true;
      const res = await get('').expect(200);
      expect(keysOf(res.body)).toEqual(['E5', 'E4', 'E3', 'E6', 'E2', 'E1']);
      expect(res.body.data.map((entry: { person: unknown }) => entry.person)).toEqual(
        unnamedAuthors,
      );
      expect(res.body.data[1]).toEqual(view('E4', unnamed(STUDENT)));
    });

    it('référentiel en erreur (exception inattendue) : auteurs par leur identifiant, jamais 500', async () => {
      vi.spyOn(referentiel, 'getPeople').mockRejectedValue(new Error('réseau coupé'));
      const res = await get('').expect(200);
      expect(res.body.data.map((entry: { person: unknown }) => entry.person)).toEqual(
        unnamedAuthors,
      );
    });

    it('un seul appel au référentiel pour toute la page, sans les auteurs absents', async () => {
      const spy = vi.spyOn(referentiel, 'getPeople');
      await get('').expect(200);
      expect(spy).toHaveBeenCalledTimes(1);
      expect([...(spy.mock.calls[0]?.[0] ?? [])].sort()).toEqual(
        [ADMIN, HEAD, STUDENT, TEACHER, UNKNOWN_TEACHER].sort(),
      );
    });

    it('pagination : page et nombre par page', async () => {
      const second = await get('?page=2&pageSize=4').expect(200);
      expect(keysOf(second.body)).toEqual(['E2', 'E1']);
      expect(second.body.pagination).toEqual({
        page: 2,
        pageSize: 4,
        totalItems: 6,
        totalPages: 2,
      });

      const beyond = await get('?page=3&pageSize=4').expect(200);
      expect(beyond.body).toEqual({
        data: [],
        pagination: { page: 3, pageSize: 4, totalItems: 6, totalPages: 2 },
      });
    });
  });

  // ---------------------------------------------------------------- Filtres

  describe('filtres (ancien JournalQueryDto : q, categorie, depuis)', () => {
    it.each([
      ['subject', ['E2', 'E1']],
      ['defense', ['E5', 'E3']],
      ['document', ['E4']],
      ['access', ['E6']],
      ['account', []],
      ['setting', []],
    ])('category=%s', async (category, expected) => {
      const res = await get(`?category=${category}`).expect(200);
      expect(keysOf(res.body)).toEqual(expected);
      expect(res.body.pagination.totalItems).toBe(expected.length);
    });

    it("since : à partir de minuit, heure de l'établissement", async () => {
      const res = await get('?since=2026-12-01').expect(200);
      expect(keysOf(res.body)).toEqual(['E5', 'E4', 'E3', 'E6', 'E2']);

      const later = await get('?since=2026-12-06').expect(200);
      expect(keysOf(later.body)).toEqual(['E5', 'E4']);

      const future = await get('?since=2027-01-01').expect(200);
      expect(future.body.data).toEqual([]);
    });

    it.each([
      // Objet, cote, opération et détail, sans tenir compte des majuscules
      ['pfe-2027-001', ['E4', 'E2', 'E1']],
      ['PFE-2027-002', ['E5']],
      ['mémoire', ['E4', 'E3']],
      ['domaine', ['E2']],
      // Identifiant de l'auteur
      [ADMIN, ['E2']],
      ['etu-0001', ['E5']],
      // Nom ou prénom de l'auteur, lu dans le référentiel (sans accents ni majuscules)
      ['lounis', ['E1']],
      ['Meriem Lounis', ['E1']],
      ['SAIDI', ['E6']],
      ['karim', ['E4']],
      // `adm-…` n'est jamais nommé : son nom semé ne le trouve pas
      ['Mansouri', []],
      ['introuvable', []],
    ])('q=%s', async (q, expected) => {
      const res = await get(`?q=${encodeURIComponent(q)}`).expect(200);
      expect(keysOf(res.body)).toEqual(expected);
    });

    it('q : les caractères spéciaux de LIKE (%, _, \\) sont cherchés tels quels', async () => {
      // Seul E4 contient un « % » (détail « Version 2 · plagiat 12 % »)
      expect(keysOf((await get('?q=%25').expect(200)).body)).toEqual(['E4']);
      expect(keysOf((await get('?q=12%20%25').expect(200)).body)).toEqual(['E4']);
      expect(keysOf((await get('?q=_').expect(200)).body)).toEqual([]);
      expect(keysOf((await get('?q=%5C').expect(200)).body)).toEqual([]);
      expect(keysOf((await get('?q=2027%25001').expect(200)).body)).toEqual([]);
    });

    it('q par nom, P2 injoignable : aucun auteur trouvé par son nom, les textes restent cherchés', async () => {
      referentiel.unavailable = true;
      expect(keysOf((await get('?q=lounis').expect(200)).body)).toEqual([]);
      expect(keysOf((await get('?q=Sujet').expect(200)).body)).toEqual(['E2', 'E1']);
    });

    it('filtres combinés', async () => {
      const res = await get('?q=pfe-2027&category=subject&since=2026-12-01').expect(200);
      expect(keysOf(res.body)).toEqual(['E2']);
    });
  });

  // ---------------------------------------------------------------- Export

  describe('export CSV', () => {
    const lines = (text: string) => text.split('\r\n');

    it('tout le journal filtré, en pièce jointe : BOM, « ; », auteur nommé ou identifiant', async () => {
      const res = await get('/export').expect(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toBe('attachment; filename="journal_pfe.csv"');
      expect(res.text.startsWith('\uFEFF')).toBe(true);
      // Heure de l'établissement, comme à l'écran (et non l'instant UTC).
      const at = (key: string) =>
        `${localDay(seed(key).createdAt, timeZone)} ${localTime(seed(key).createdAt, timeZone)}`;
      expect(lines(res.text.slice(1))).toEqual([
        CSV_HEADER,
        `"${at('E5')}";"${UNKNOWN_TEACHER}";"Enseignant";"Soutenance programmée";"PFE-2027-002 · etu-0001";"S-0002 · 15 juin 2027"`,
        `"${at('E4')}";"Karim Ouali";"Étudiant";"Mémoire déposé";"PFE-2027-001 · ${STUDENT}";"Version 2 · plagiat 12 %"`,
        `"${at('E3')}";"Plateforme";"Automatique";"Rappel envoyé";"S-0001";"Pièce manquante : mémoire"`,
        `"${at('E6')}";"Idir Saïdi";"Enseignant";"Accès refusé";"Pièce 4";"'=HYPERLINK(""x"")"`,
        `"${at('E2')}";"${ADMIN}";"Administration";"Sujet validé";"PFE-2027-001";"Domaine vérifié"`,
        `"${at('E1')}";"Meriem Lounis";"Enseignant";"Sujet soumis";"PFE-2027-001";""`,
      ]);
    });

    it('mêmes filtres que la liste', async () => {
      const res = await get('/export?category=subject&since=2026-12-01').expect(200);
      expect(lines(res.text.slice(1))).toEqual([
        CSV_HEADER,
        // E2 : le 1er décembre à 00:30, heure de l'établissement (30 novembre à 23:30 UTC).
        `"2026-12-01 00:30";"${ADMIN}";"Administration";"Sujet validé";"PFE-2027-001";"Domaine vérifié"`,
      ]);

      const none = await get('/export?q=introuvable').expect(200);
      expect(none.text).toBe(`\uFEFF${CSV_HEADER}`);
    });

    it('P2 injoignable : chaque auteur désigné par son identifiant, jamais 500', async () => {
      referentiel.unavailable = true;
      const res = await get('/export').expect(200);
      const authors = lines(res.text.slice(1))
        .slice(1)
        .map((line) => line.split(';')[1]);
      expect(authors).toEqual([
        `"${UNKNOWN_TEACHER}"`,
        `"${STUDENT}"`,
        '"Plateforme"',
        `"${HEAD}"`,
        `"${ADMIN}"`,
        `"${TEACHER}"`,
      ]);
    });
  });

  it('la lecture ne modifie pas le journal (ajout seul)', async () => {
    const before = await prisma.journalEntry.count();
    await get('').expect(200);
    await get('/export').expect(200);
    expect(await prisma.journalEntry.count()).toBe(before);
  });
});
