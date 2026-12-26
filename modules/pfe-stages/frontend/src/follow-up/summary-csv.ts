import { STATUS_LABELS as DEFENSE_LABELS } from '../defenses/labels';
import { DOCUMENTS } from '../files/labels';
import { formatDate, formatDateTime } from '../lib/format';
import { DOMAIN_LABELS, SPECIALTY_LABELS } from '../subjects/labels';
import { toCsv } from './csv';
import type { SummaryRow } from './types';

/** Personnes et salles d'une ligne, à nommer avant de l'écrire. */
export const namedIds = ({ studentId, supervisorId, defense }: SummaryRow) => [
  studentId,
  supervisorId,
  defense?.roomId,
  defense?.presidentId,
];

const HEADER = [
  'Étudiant',
  'Spécialité',
  'Sujet',
  'Domaine',
  'Encadrant',
  'Affecté le',
  'Dossier',
  'Pièces manquantes',
  'Soutenance',
  'Date de soutenance',
  'Salle',
  'Président du jury',
];

export function summaryCsv(rows: readonly SummaryRow[], name: (id: string) => string) {
  return toCsv([
    HEADER,
    ...rows.map((row) => {
      const { defense } = row;
      return [
        name(row.studentId),
        row.specialty ? SPECIALTY_LABELS[row.specialty] : '',
        row.subjectTitle,
        row.domain ? DOMAIN_LABELS[row.domain] : '',
        name(row.supervisorId),
        formatDate(row.assignedAt),
        row.fileStatus === 'complete' ? 'Complet' : 'Incomplet',
        row.missingDocuments.map((type) => DOCUMENTS[type].title).join(', '),
        defense ? DEFENSE_LABELS[defense.status].label : 'Non programmée',
        defense ? formatDateTime(defense.startsAt) : '',
        defense ? name(defense.roomId) : '',
        defense?.presidentId ? name(defense.presidentId) : '',
      ];
    }),
  ]);
}
