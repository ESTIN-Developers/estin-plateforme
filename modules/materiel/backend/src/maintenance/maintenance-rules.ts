import { addDays } from '../common/dates.js';

export type Due = 'suspended' | 'overdue' | 'soon' | 'planned';

/** Situation d'une échéance : « à prévoir » dès que son délai de rappel commence. */
export function dueOf(
  plan: { plannedOn: string; reminderDays: number; active: boolean },
  day: string,
): Due {
  if (!plan.active) return 'suspended';
  if (plan.plannedOn < day) return 'overdue';
  return addDays(plan.plannedOn, -plan.reminderDays) <= day ? 'soon' : 'planned';
}

/** La périodicité court à partir de la réalisation : un retard ne laisse pas une échéance déjà passée. */
export const nextDueOn = (completedOn: string, periodDays: number): string =>
  addDays(completedOn, periodDays);
