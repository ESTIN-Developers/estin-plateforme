'use client';

import { useCallback } from 'react';
import { Alert, DataTable, PageHeader, Ref } from '../../ui';
import { listSupervisedProjects, type ProjectSummary } from '../../api';
import { LoadErrorAlert } from '../../components/error-alert';
import { DOCUMENT_TYPE_LABELS, nameLabel, personName } from '../../format';
import { PATHS } from '../../paths';
import { useApiData } from '../../use-api-data';
import { missingDocuments } from '../../project-labels';

/** Étudiants encadrés dans la campagne en cours et état de leur dossier (`enseignant/encadres`). */
export function TeacherSupervisedPage() {
  const load = useCallback(() => listSupervisedProjects(), []);
  const { state } = useApiData(load);

  return (
    <>
      <PageHeader
        title="Étudiants encadrés"
        description="Déposez l'autorisation de soutenance quand le travail est prêt à être présenté. L'étudiant pourra alors déposer son mémoire final et son rapport de plagiat."
      />
      {state.status === 'loading' && <p>Chargement des dossiers…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Dossiers indisponibles" />
      )}
      {state.status === 'ready' && state.data.data.length === 0 && (
        <Alert tone="info" title="Aucun étudiant n'est encore affecté à vos sujets">
          <p>Les étudiants apparaîtront ici dès que vous aurez accepté une candidature.</p>
          <a href={PATHS.teacherApplications()}>Voir les candidatures</a>
        </Alert>
      )}
      {state.status === 'ready' && state.data.data.length > 0 && (
        <DataTable<ProjectSummary>
          caption="Étudiants encadrés"
          hideCaption
          columns={[
            {
              key: 'student',
              header: 'Étudiant',
              render: (row) => (
                <a
                  href={PATHS.teacherProject(row.id)}
                  aria-label={personName(row.student) ? undefined : `Dossier ${row.student.id}`}
                >
                  {nameLabel(row.student)}
                </a>
              ),
            },
            {
              key: 'studentId',
              header: 'Identifiant',
              nowrap: true,
              render: (row) => row.student.id,
            },
            { key: 'subject', header: 'Sujet', nowrap: true, render: (row) => row.subject.ref },
            {
              key: 'authorization',
              header: 'Autorisation',
              render: (row) =>
                missingDocuments(row).includes('authorization') ? 'À déposer' : 'Déposée',
            },
            {
              key: 'project',
              header: 'Dossier',
              render: (row) => {
                const missing = missingDocuments(row);
                return row.complete || missing.length === 0
                  ? 'Complet'
                  : `Manquant\u00a0: ${missing.map((type) => DOCUMENT_TYPE_LABELS[type]).join(', ')}`;
              },
            },
            {
              key: 'defense',
              header: 'Soutenance',
              render: (row) =>
                row.defenseRef ? (
                  <a href={PATHS.teacherDefense(row.defenseRef)}>
                    <Ref>{row.defenseRef}</Ref>
                  </a>
                ) : row.complete ? (
                  'À programmer'
                ) : (
                  'Pas encore possible'
                ),
            },
          ]}
          rows={state.data.data}
          getRowKey={(row) => String(row.id)}
        />
      )}
    </>
  );
}
