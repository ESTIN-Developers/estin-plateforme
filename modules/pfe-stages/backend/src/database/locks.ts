import type { Tx } from './prisma.service.js';

/**
 * Verrou consultatif tenu jusqu'à la fin de la transaction : les transactions qui demandent le même
 * nom passent une à une. À prendre avant de lire ce que la règle vérifie.
 */
export async function acquireLock(tx: Tx, name: string): Promise<void> {
  const key = `pfe_stages:${name}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
