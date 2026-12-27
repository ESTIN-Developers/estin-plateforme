import type { Tx } from '../database/prisma.service.js';
import type { Subject } from '../generated/prisma/client.js';
import type { SubjectStatus } from './subject-rules.js';

export const UNKNOWN_SUBJECT = "Ce sujet n'existe pas.";

const DECIDED: readonly SubjectStatus[] = ['approved', 'rejected', 'changes_requested'];

/** Verrouille un sujet jusqu'à la fin de la transaction, puis le relit. */
export async function lockSubject(tx: Tx, id: string): Promise<Subject | null> {
  await tx.$executeRaw`SELECT 1 FROM pfe_stages.subjects WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.subject.findUnique({ where: { id } });
}

/**
 * Change le statut d'un sujet verrouillé et l'inscrit dans son historique. L'appelant a déjà vérifié
 * la transition. Un sujet qui se rouvre (`closed` → `approved`) garde sa date de décision.
 */
export async function setSubjectStatus(
  tx: Tx,
  change: {
    subject: Subject;
    status: SubjectStatus;
    actorId: string;
    reason: string | null;
    now: Date;
  },
): Promise<Subject> {
  const { subject, status, actorId, reason, now } = change;
  const isDecision = DECIDED.includes(status) && subject.status !== 'closed';
  await tx.subjectEvent.create({
    data: { subjectId: subject.id, fromStatus: subject.status, toStatus: status, actorId, reason },
  });
  return tx.subject.update({
    where: { id: subject.id },
    data: {
      status,
      reason,
      updatedAt: now,
      ...(status === 'submitted' ? { submittedAt: now } : {}),
      ...(isDecision ? { decidedAt: now } : {}),
    },
  });
}
