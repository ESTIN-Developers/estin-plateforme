import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';
import { PfePrismaService } from './pfe-prisma.service.js';

/**
 * Instants enregistrés par le module sur un serveur PostgreSQL réglé sur un autre fuseau qu'UTC
 * (cas d'un PostgreSQL installé sur un poste en Algérie) : sans sessions en UTC, l'adaptateur `pg`
 * de Prisma décalait chaque instant d'une heure, à l'écriture comme à la lecture.
 */
describe('PfePrismaService : instants sur un serveur hors UTC', () => {
  let db: PfeTestDatabase;
  let client: pg.Client;
  let prisma: PfePrismaService;
  const previousUrl = process.env['PFE_DATABASE_URL'];

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    db.migrate();
    const name = new URL(db.url).pathname.slice(1);
    client = new pg.Client({ connectionString: db.url });
    await client.connect();
    await client.query(`ALTER DATABASE "${name}" SET timezone TO 'Africa/Algiers'`);
    process.env['PFE_DATABASE_URL'] = db.url;
    prisma = new PfePrismaService();
    await prisma.$connect();
  });

  afterAll(async () => {
    if (previousUrl === undefined) delete process.env['PFE_DATABASE_URL'];
    else process.env['PFE_DATABASE_URL'] = previousUrl;
    try {
      await prisma?.$disconnect();
      await client?.end();
    } finally {
      await db?.drop();
    }
  });

  it('les sessions du module sont en UTC', async () => {
    const rows = await prisma.$queryRaw<{ tz: string }[]>`SELECT current_setting('TimeZone') AS tz`;
    expect(rows[0]?.tz).toBe('UTC');
  });

  it('un instant écrit par le module est le même pour PostgreSQL et à la relecture', async () => {
    const at = new Date('2026-12-21T07:10:00.000Z');
    const entry = await prisma.journalEntry.create({
      data: { createdAt: at, categorie: 'PARAMETRE', action: 'Test du fuseau', objet: 'Fuseau' },
    });

    const stored = await client.query<{ same: boolean }>(
      'SELECT created_at = $1::timestamptz AS same FROM pfe.journal WHERE id = $2',
      [at.toISOString(), entry.id],
    );
    expect(stored.rows[0]?.same).toBe(true);
    const read = await prisma.journalEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(read.createdAt.toISOString()).toBe(at.toISOString());
  });

  it('un instant écrit par PostgreSQL est relu tel quel par le module', async () => {
    const inserted = await client.query<{ id: number }>(
      `INSERT INTO pfe.journal (created_at, categorie, action, objet)
       VALUES ('2026-12-20 09:00:00+01', 'PARAMETRE', 'Test du fuseau', 'Fuseau') RETURNING id`,
    );
    const read = await prisma.journalEntry.findUniqueOrThrow({
      where: { id: inserted.rows[0]?.id ?? 0 },
    });
    expect(read.createdAt.toISOString()).toBe('2026-12-20T08:00:00.000Z');
  });
});
