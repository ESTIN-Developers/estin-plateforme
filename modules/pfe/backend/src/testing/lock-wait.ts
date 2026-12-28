import type { PfePrismaService } from '../database/pfe-prisma.service.js';

/**
 * Attend qu'une requête de la base jetable soit bloquée sur un verrou de PostgreSQL (au plus 15 s),
 * pour les tests de concurrence (`*.db.spec.ts`) : une requête lancée pendant qu'une transaction
 * tient un verrou doit l'attendre, et pas seulement être lente. Lève si aucune n'attend.
 */
export async function waitForLockWait(prisma: PfePrismaService): Promise<void> {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if ((row?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Aucune requête n'attend de verrou.");
}
