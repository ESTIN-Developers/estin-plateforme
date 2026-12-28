import type { ReactNode } from 'react';
import { DataTable } from '../ui';
import type { ActivityEntry, DataList, Subject } from '../api';
import { EMPTY, SUBJECT_STATUS_LABELS, authorLabel, formatDateTime, formatNumber } from '../format';
import type { Settled } from '../settle';
import { LoadErrorAlert } from './error-alert';

interface SheetRow {
  label: string;
  value: ReactNode;
}

/** Fiche d'un sujet (pages de l'enseignant et de la scolarité). */
export function SubjectSheet({ subject }: { subject: Subject }) {
  const rows: SheetRow[] = [
    { label: 'Statut', value: SUBJECT_STATUS_LABELS[subject.status] },
    { label: 'Domaine', value: subject.domain ?? EMPTY },
    { label: 'Description', value: subject.description ?? EMPTY },
    { label: 'Problématique', value: subject.problemStatement ?? EMPTY },
    {
      label: 'Résultats attendus',
      value:
        subject.expectedResults && subject.expectedResults.length > 0 ? (
          <ul>
            {subject.expectedResults.map((item, index) => (
              // Deux résultats peuvent avoir le même texte : la position sert de clé.
              <li key={index}>{item}</li>
            ))}
          </ul>
        ) : (
          EMPTY
        ),
    },
    { label: 'Technologies', value: subject.technologies?.join(', ') || EMPTY },
    { label: 'Compétences souhaitées', value: subject.skills ?? EMPTY },
    { label: 'Conditions particulières', value: subject.conditions ?? 'Aucune' },
    {
      label: "Nombre d'étudiants",
      value: subject.capacity ? formatNumber(subject.capacity) : EMPTY,
    },
  ];
  return (
    <DataTable<SheetRow>
      caption="Fiche du sujet"
      hideCaption
      rowHeaders
      columns={[
        { key: 'label', header: 'Rubrique' },
        { key: 'value', header: 'Détail', render: (row) => row.value },
      ]}
      rows={rows}
      getRowKey={(row) => row.label}
    />
  );
}

/**
 * Historique d'un sujet (facultatif : son échec n'efface pas la fiche). Auteur d'une opération :
 * son nom, sinon son identifiant (`authorLabel`) ; « — » pour une opération automatique.
 */
export function SubjectHistory({ history }: { history: Settled<DataList<ActivityEntry>> }) {
  if (!history.ok) {
    return <LoadErrorAlert error={history.error} title="Historique indisponible" />;
  }
  return (
    <DataTable<ActivityEntry>
      caption="Historique du sujet"
      columns={[
        { key: 'at', header: 'Date', nowrap: true, render: (row) => formatDateTime(row.at) },
        { key: 'action', header: 'Opération' },
        { key: 'person', header: 'Par', render: (row) => authorLabel(row.person) },
        { key: 'detail', header: 'Détail', render: (row) => row.detail ?? EMPTY },
      ]}
      rows={history.value.data}
      getRowKey={(row) => String(row.id)}
      emptyMessage="Aucune opération enregistrée pour ce sujet."
    />
  );
}
