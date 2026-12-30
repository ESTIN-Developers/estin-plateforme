import type { RequestStatus } from '../generated/prisma/enums.js';

export const REQUEST_STATUSES = [
  'pending',
  'approved',
  'in_progress',
  'delivered',
  'refused',
] as const satisfies readonly RequestStatus[];

/** Cycle d'US16 : En attente → Validée → En cours → Livrée, ou Refusée depuis « En attente ». */
const NEXT: Record<RequestStatus, readonly RequestStatus[]> = {
  pending: ['approved', 'refused'],
  approved: ['in_progress'],
  in_progress: ['delivered'],
  delivered: [],
  refused: [],
};

export const canMove = (from: RequestStatus, to: RequestStatus): boolean => NEXT[from].includes(to);

/** Une décision (validation ou refus) n'est possible qu'une fois. */
export const isDecision = (to: RequestStatus): boolean => to === 'approved' || to === 'refused';
