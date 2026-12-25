import { moduleError } from '../common/errors.js';
import { acquireLock } from '../database/locks.js';
import type { Tx } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

export const UNKNOWN_APPLICATION = "Cette candidature n'existe pas.";

export const applicationStatusConflict = () =>
  moduleError(
    409,
    'APPLICATION_STATUS_INVALID',
    "Cette candidature n'est plus en attente. Actualisez la page pour voir où elle en est.",
  );

/**
 * Les dépôts de candidature et les affectations d'un même étudiant passent un à un. À prendre avant
 * le verrou d'un sujet.
 */
export const lockStudent = (tx: Tx, studentId: string) => acquireLock(tx, `student:${studentId}`);

export async function hasActiveAssignment(tx: Tx, studentId: string): Promise<boolean> {
  return (await tx.assignment.count({ where: { studentId, status: 'active' } })) > 0;
}

/**
 * Sort une candidature de l'attente. La condition est dans la mise à jour : un retrait et une
 * décision simultanés ne peuvent pas passer tous les deux.
 */
export async function leavePending(
  tx: Tx,
  id: string,
  data: Prisma.ApplicationUpdateManyMutationInput,
): Promise<void> {
  const { count } = await tx.application.updateMany({ where: { id, status: 'pending' }, data });
  if (count === 0) throw applicationStatusConflict();
}
