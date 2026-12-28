'use client';

import { useCallback } from 'react';
import { DataTable, PageHeader } from '../../ui';
import { listMyJuries, type Defense } from '../../api';
import { LoadErrorAlert } from '../../components/error-alert';
import { OpenDefenseForm } from '../../components/open-defense-form';
import {
  DEFENSE_STATUS_LABELS,
  EMPTY,
  JURY_ROLE_LABELS,
  formatDate,
  formatTime,
  nameLabel,
  personName,
} from '../../format';
import { PATHS } from '../../paths';
import { useApiData } from '../../use-api-data';

/**
 * Soutenances de la campagne en cours où l'enseignant siège (`enseignant/jurys`). Le président
 * dépose aussi le rapport d'une soutenance d'une campagne précédente (R37/R38) : l'API ne la liste
 * plus ici (`juries/mine` : campagne en cours), mais l'accueil la compte (`reportsToFile`, toutes
 * campagnes) et l'avis de programmation donne sa cote ; « Ouvrir une soutenance par sa cote » y mène.
 */
export function TeacherJuriesPage() {
  const load = useCallback(() => listMyJuries(), []);
  const { state } = useApiData(load);

  return (
    <>
      <PageHeader
        title="Mes jurys"
        description="Les soutenances de la campagne en cours où vous siégez. Le président du jury dépose le rapport après la soutenance."
      />
      {state.status === 'loading' && <p>Chargement de vos jurys…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Jurys indisponibles" />
      )}
      {state.status === 'ready' && (
        <DataTable<Defense>
          caption="Mes jurys"
          hideCaption
          columns={[
            {
              key: 'date',
              header: 'Date',
              nowrap: true,
              render: (row) =>
                `${formatDate(row.start)}, ${formatTime(row.start)} à ${formatTime(row.end)}`,
            },
            { key: 'room', header: 'Salle', render: (row) => row.room.label ?? row.room.id },
            {
              key: 'student',
              header: 'Étudiant',
              render: (row) => (
                <a
                  href={PATHS.teacherDefense(row.ref)}
                  aria-label={personName(row.student) ? undefined : `Soutenance ${row.ref}`}
                >
                  {nameLabel(row.student)}
                </a>
              ),
            },
            {
              key: 'subject',
              header: 'Sujet',
              nowrap: true,
              render: (row) => row.subject?.ref ?? EMPTY,
            },
            {
              key: 'myRole',
              header: 'Votre rôle',
              render: (row) => (row.myRole ? JURY_ROLE_LABELS[row.myRole] : EMPTY),
            },
            {
              key: 'jury',
              header: 'Jury',
              render: (row) => row.jury.map((member) => nameLabel(member)).join(', '),
            },
            {
              key: 'status',
              header: 'État',
              render: (row) => (
                <>
                  {DEFENSE_STATUS_LABELS[row.status]}
                  {row.myRole === 'president' && row.status === 'scheduled' && (
                    <>
                      <br />
                      Rapport à déposer par vous après la soutenance
                    </>
                  )}
                </>
              ),
            },
          ]}
          rows={state.data.data}
          getRowKey={(row) => row.ref}
          emptyMessage="Vous n'êtes membre d'aucun jury de la campagne en cours. La scolarité vous préviendra par un avis dès qu'une soutenance vous sera attribuée."
        />
      )}
      <OpenDefenseForm pathOf={PATHS.teacherDefense}>
        Pour une soutenance d&apos;une campagne précédente dont vous présidez le jury et dont le
        rapport reste à déposer&nbsp;: sa cote figure dans l&apos;avis de programmation.
      </OpenDefenseForm>
    </>
  );
}
