import type { Tx } from '../database/prisma.service.js';
import {
  notify,
  type NewNotification,
  type NotificationType,
} from '../notifications/notifications.service.js';
import { seatsOf, type Seat } from './conflict-rules.js';
import type { DefenseFacts } from './defense-record.js';
import type { SlotContent } from './slot-rules.js';

export interface Planned {
  facts: DefenseFacts;
  slot: SlotContent;
}

function convocation(
  type: NotificationType,
  { facts, slot }: Planned,
  { personId, role }: Seat,
  previous?: SlotContent,
): NewNotification {
  return {
    recipientId: personId,
    type,
    params: {
      subjectId: facts.subjectId,
      title: facts.title,
      defenseId: facts.id,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      roomId: slot.roomId,
      role,
      ...(previous
        ? { previousStartsAt: previous.startsAt.toISOString(), previousRoomId: previous.roomId }
        : {}),
    },
    // La soutenance annulée n'existe plus, ou la personne n'y siège plus : renvoi vers la liste.
    link: type === 'defense_unscheduled' ? '/soutenances' : `/soutenances/${facts.id}`,
  };
}

/** L'étudiant, l'encadrant et les examinateurs, chacun une fois (PFE-27). */
export const scheduledConvocations = (planned: Planned) =>
  seatsOf(planned.facts).map((seat) => convocation('defense_scheduled', planned, seat));

export const unscheduledConvocations = (planned: Planned) =>
  seatsOf(planned.facts).map((seat) => convocation('defense_unscheduled', planned, seat));

/**
 * Après un changement de plage ou de jury : ceux qui restent apprennent le changement et l'ancienne
 * plage, les nouveaux examinateurs sont convoqués, ceux qui sortent du jury sont libérés.
 */
export function rescheduledConvocations(before: Planned, after: Planned): NewNotification[] {
  const expected = seatsOf(before.facts);
  const convened = seatsOf(after.facts);
  const wasExpected = new Set(expected.map((seat) => seat.personId));
  const isExpected = new Set(convened.map((seat) => seat.personId));
  return [
    ...convened.map((seat) =>
      wasExpected.has(seat.personId)
        ? convocation('defense_rescheduled', after, seat, before.slot)
        : convocation('defense_scheduled', after, seat),
    ),
    ...expected
      .filter((seat) => !isExpected.has(seat.personId))
      .map((seat) => convocation('defense_unscheduled', before, seat)),
  ];
}

/** À appeler dans la transaction qui change le planning. */
export async function sendAll(tx: Tx, notifications: NewNotification[]): Promise<void> {
  for (const notification of notifications) await notify(tx, notification);
}
