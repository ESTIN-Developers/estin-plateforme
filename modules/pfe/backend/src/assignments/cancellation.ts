import type { StatutSoutenance } from '../generated/prisma/client.js';
import type { CancellationBlocker } from './assignments.dto.js';

/**
 * Ce que la règle de l'annulation lit d'une affectation : sa soutenance (une soutenance annulée est
 * supprimée, il n'en reste rien) et le nombre de pièces de son dossier.
 */
export interface CancellationFacts {
  soutenance: { statut: StatutSoutenance } | null;
  _count: { documents: number };
}

/** Sélection Prisma des faits de `CancellationFacts`, pour un `include` d'affectation. */
export const CANCELLATION_INCLUDE = {
  soutenance: { select: { statut: true } },
  _count: { select: { documents: true } },
} as const;

/**
 * Seule source de la règle « l'affectation peut-elle être annulée ? » (M-5), lue par le refus de
 * l'annulation (409) et par l'état des affectations (`cancellationBlocker`). Dans l'ordre : la
 * soutenance (programmée : à annuler d'abord ; tenue, rapport déposé : plus rien à faire), puis les
 * pièces déposées. `null` : annulable.
 */
export function cancellationBlocker(facts: CancellationFacts): CancellationBlocker | null {
  if (facts.soutenance) {
    return facts.soutenance.statut === 'PROGRAMMEE' ? 'defense-scheduled' : 'defense-held';
  }
  return facts._count.documents > 0 ? 'documents' : null;
}

const REFUSALS: Record<CancellationBlocker, string> = {
  'defense-scheduled': "La soutenance est programmée : annulez-la d'abord.",
  'defense-held':
    "La soutenance a eu lieu (rapport déposé) : l'affectation ne peut plus être annulée.",
  documents:
    "Des pièces sont déjà déposées dans le dossier : l'affectation ne peut plus être annulée.",
};

/** Message du refus (409) de l'annulation pour cette raison. */
export function cancellationRefusal(blocker: CancellationBlocker): string {
  return REFUSALS[blocker];
}
