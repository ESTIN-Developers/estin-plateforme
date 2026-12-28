import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Tables métier du module : 11 reprises de l'ancienne application, plus deux règles propres au PFE
 * qui étaient portées par des tables supprimées (éligibilité aux jurys, salles ouvertes aux soutenances).
 */
const PFE_TABLES = [
  'affectations',
  'campagnes',
  'candidatures',
  'documents',
  'journal',
  'jury_eligibilites',
  'jury_membres',
  'notifications',
  'plages_soutenance',
  'reglages_notification',
  'salles_disponibilite',
  'soutenances',
  'sujets',
];

describe('schéma PostgreSQL pfe', () => {
  let db: PfeTestDatabase;
  let client: pg.Client;

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    client = new pg.Client({ connectionString: db.url });
    await client.connect();
  });

  afterAll(async () => {
    try {
      await client?.end();
    } finally {
      await db?.drop();
    }
  });

  it("les migrations s'appliquent sur une base vide et créent le schéma pfe", async () => {
    const pfeSchema =
      "SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'pfe'";
    expect((await client.query(pfeSchema)).rowCount).toBe(0);

    db.migrate();

    expect((await client.query(pfeSchema)).rowCount).toBe(1);
    const tables = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'pfe' AND table_name <> '_prisma_migrations'
        ORDER BY table_name`,
    );
    expect(tables.rows.map((r) => r.table_name)).toEqual(PFE_TABLES);
    expect(tables.rowCount).toBe(13);
  });

  it('aucune table de personnes ni de salles, aucune table hors du schéma pfe', async () => {
    const elsewhere = await client.query(
      `SELECT table_schema, table_name FROM information_schema.tables
        WHERE table_schema NOT IN ('pfe', 'pg_catalog', 'information_schema')`,
    );
    expect(elsewhere.rows).toEqual([]);
    const removed = await client.query(
      `SELECT table_name FROM information_schema.tables
        WHERE table_name IN ('users', 'sessions', 'password_reset_tokens', 'connexions_google',
                             'etudiants', 'enseignants', 'salles')`,
    );
    expect(removed.rowCount).toBe(0);
  });

  it('les réglages des avis tiennent sur une seule ligne (id = 1)', async () => {
    await client.query('INSERT INTO pfe.reglages_notification (id, updated_at) VALUES (1, now())');
    await expect(
      client.query('INSERT INTO pfe.reglages_notification (id, updated_at) VALUES (2, now())'),
    ).rejects.toThrow(/reglages_notification_une_ligne/);
  });

  it("le journal n'accepte que des ajouts", async () => {
    await client.query(
      `INSERT INTO pfe.journal (categorie, action, objet) VALUES ('PARAMETRE', 'Essai', 'Test')`,
    );
    await expect(client.query('DELETE FROM pfe.journal')).rejects.toThrow(
      /journal des opérations ne peut pas être modifié/,
    );
    await expect(client.query(`UPDATE pfe.journal SET action = 'Autre'`)).rejects.toThrow(
      /journal des opérations ne peut pas être modifié/,
    );
  });
});
