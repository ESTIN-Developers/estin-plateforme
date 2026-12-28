import { DataTable } from '../ui';
import type { Defense, JuryMember } from '../api';
import {
  JURY_DECISION_LABELS,
  JURY_ROLE_LABELS,
  formatDate,
  formatGrade,
  formatTime,
  nameLabel,
} from '../format';

/** « 15/06/2027 de 09:00 à 10:00 » (heure de l'établissement). */
export const defenseWhen = (defense: Defense) =>
  `${formatDate(defense.start)} de ${formatTime(defense.start)} à ${formatTime(defense.end)}`;

/** « 09:00 – 10:00 » (heure de l'établissement). */
export const hoursLabel = (defense: Defense) =>
  `${formatTime(defense.start)} – ${formatTime(defense.end)}`;

/** Jury : noms des membres, le président signalé ; « — » pour un nom inconnu du référentiel. */
export const juryLabel = (defense: Defense) =>
  defense.jury
    .map((member) =>
      member.role === 'president' ? `${nameLabel(member)} (président)` : nameLabel(member),
    )
    .join(', ');

/** Décision du jury et note : « Admis avec corrections, 15,5 sur 20 ». */
export function decisionLabel(defense: Defense): string | null {
  if (!defense.decision) return null;
  const decision = JURY_DECISION_LABELS[defense.decision];
  return defense.grade === null || defense.grade === undefined
    ? decision
    : `${decision}, ${formatGrade(defense.grade)}`;
}

/** Jury de la soutenance : rôle et nom de chaque membre (« — » si le référentiel l'ignore). */
export function JuryTable({ jury }: { jury: JuryMember[] }) {
  return (
    <DataTable<JuryMember>
      caption="Jury de soutenance"
      rowHeaders
      columns={[
        { key: 'role', header: 'Rôle', render: (row) => JURY_ROLE_LABELS[row.role] },
        { key: 'name', header: 'Enseignant', render: (row) => nameLabel(row) },
      ]}
      rows={jury}
      getRowKey={(row) => `${row.role}-${row.id}`}
    />
  );
}
