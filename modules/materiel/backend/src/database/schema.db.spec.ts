import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedMateriel } from '../../prisma/seed-data.js';
import { MaterielPrismaService } from './materiel-prisma.service.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';

describe('schéma PostgreSQL materiel et jeu de données', () => {
  let db: TestDatabase;
  let prisma: MaterielPrismaService;
  beforeAll(async () => {
    db = await createTestDatabase();
    process.env['MATERIEL_DATABASE_URL'] = db.url;
    prisma = new MaterielPrismaService();
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await db.drop();
  });

  it('les migrations créent 19 tables dans materiel, et rien ailleurs', async () => {
    const tables = await db.sql<{ table_schema: string }>(
      `SELECT table_schema FROM information_schema.tables
        WHERE table_schema NOT IN ('pg_catalog', 'information_schema')`,
    );
    expect(tables).toHaveLength(19);
    expect(new Set(tables.map((table) => table.table_schema))).toEqual(new Set(['materiel']));
  });

  it('n’a aucune colonne pour un nom, une adresse ou un mot de passe de personne', async () => {
    const columns = await db.sql<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'materiel'
          AND column_name ~ '(first|last|full)_?name|email|password|phone'`,
    );
    expect(columns).toEqual([]);
  });

  it('ouvre des sessions en UTC, même si le serveur a un autre fuseau', async () => {
    const name = new URL(db.url).pathname.slice(1);
    await db.sql(`ALTER DATABASE "${name}" SET timezone TO 'Africa/Algiers'`);
    const [row] = await prisma.$queryRaw<{ tz: string }[]>`SELECT current_setting('TimeZone') tz`;
    expect(row?.tz).toBe('UTC');
  });

  it('le jeu de données est rejouable et n’écrase rien', async () => {
    const options = { adminId: 'adm-0001', demo: true };
    expect(await seedMateriel(prisma, options)).toBe(true);
    await prisma.member.update({ where: { personId: 'etu-0055' }, data: { role: 'permanent' } });
    const before = await prisma.equipment.count();
    expect(before).toBe(24);
    expect(await seedMateriel(prisma, options)).toBe(false);
    expect(await prisma.equipment.count()).toBe(before);
    expect(await prisma.member.count()).toBe(5);
    expect((await prisma.member.findUniqueOrThrow({ where: { personId: 'etu-0055' } })).role).toBe(
      'permanent',
    );
    expect(await prisma.member.findUnique({ where: { personId: 'etu-0001' } })).toBeNull();
  });

  it('la base refuse elle-même les états impossibles', async () => {
    const refused: [string, RegExp][] = [
      ['UPDATE materiel.components SET quantity = -1', /components_quantity_check/],
      [
        `UPDATE materiel.equipment SET state = 'available' WHERE current_user_id IS NOT NULL`,
        /equipment_user_state_check/,
      ],
      [
        `UPDATE materiel.requests SET status = 'refused', decision_reason = ' ' WHERE status = 'pending'`,
        /requests_refusal_reason_check/,
      ],
      ['UPDATE materiel.loans SET returned_quantity = quantity + 1', /loans_returned_check/],
      ['DELETE FROM materiel.equipment_movements', /ajout seul/],
      ['UPDATE materiel.request_events SET author_id = author_id', /ajout seul/],
      ['TRUNCATE materiel.stock_movements', /ajout seul/],
    ];
    for (const [statement, reason] of refused) {
      await expect(db.sql(statement), statement).rejects.toThrow(reason);
    }
  });
});
