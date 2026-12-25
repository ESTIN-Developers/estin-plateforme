'use client';

import { Alert, type ApiClientError } from '@estin/shell-ui';
import { formatDate, formatTime } from '../lib/format';
import { pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useNames } from '../lib/use-names';
import { ROLE_LABELS } from './labels';
import type { DefenseConflict } from './types';

function conflictsOf(error: ApiClientError): DefenseConflict[] {
  if (error.code !== 'PFE_STAGES_DEFENSE_CONFLICT') return [];
  const detail = error.detail as { conflicts?: DefenseConflict[] } | null | undefined;
  return detail?.conflicts ?? [];
}

function sentence(conflict: DefenseConflict, name: (id: string) => string) {
  const { personId, role, roomId, startsAt, endsAt } = conflict;
  const when = `le ${formatDate(startsAt)} de ${formatTime(startsAt)} à ${formatTime(endsAt)}`;
  if (!personId || !role) return `${name(roomId)} : salle déjà occupée ${when}.`;
  return `${name(personId)} participe déjà à une autre soutenance (${ROLE_LABELS[role].toLowerCase()}) ${when}, ${name(roomId)}.`;
}

/** Échec d'une programmation ; un conflit de planning est détaillé, personne par personne. */
export function SchedulingError({ session, error }: { session: Session; error: ApiClientError }) {
  const conflicts = conflictsOf(error);
  const name = useNames(
    session,
    conflicts.flatMap((conflict) => [conflict.personId, conflict.roomId]),
  );
  if (conflicts.length === 0) return <Alert tone="error">{error.message}</Alert>;
  return (
    <Alert tone="error" title="Conflit de planning">
      <ul>
        {conflicts.map((conflict) => (
          <li key={`${conflict.defenseId}-${conflict.kind}-${conflict.personId}`}>
            {sentence(conflict, name)}{' '}
            <a href={pagePath(`/soutenances/${conflict.defenseId}`)}>Voir cette soutenance</a>
          </li>
        ))}
      </ul>
      <p>Choisissez une autre plage ou un autre jury.</p>
    </Alert>
  );
}
