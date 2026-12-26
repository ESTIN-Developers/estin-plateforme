import type { Tx } from '../database/prisma.service.js';

/** Pièces d'un dossier de PFE, dans l'ordre d'affichage. */
export const DOCUMENT_TYPES = ['authorization', 'thesis', 'plagiarism_report'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Pièces encore absentes ; un dossier sans pièce manquante est complet et peut être programmé. */
export function missingDocuments(uploaded: Iterable<{ type: string }>): DocumentType[] {
  const present = new Set([...uploaded].map(({ type }) => type));
  return DOCUMENT_TYPES.filter((type) => !present.has(type));
}

/** À inclure dans une requête sur les affectations pour appeler `missingDocuments`. */
export const UPLOADED_TYPES = {
  documents: { select: { type: true }, distinct: ['type'] },
} as const satisfies NonNullable<Parameters<Tx['assignment']['findMany']>[0]>['include'];

/**
 * Verrouille un dossier (l'affectation) jusqu'à la fin de la transaction : un dépôt et une
 * programmation du même dossier passent l'un après l'autre.
 */
export async function lockPfeFile(tx: Tx, assignmentId: string) {
  await tx.$executeRaw`
    SELECT 1 FROM pfe_stages.assignments WHERE id = ${assignmentId}::uuid FOR UPDATE`;
  return tx.assignment.findUnique({
    where: { id: assignmentId },
    include: { subject: true, defense: true, ...UPLOADED_TYPES },
  });
}
