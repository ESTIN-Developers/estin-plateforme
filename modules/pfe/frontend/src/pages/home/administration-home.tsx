'use client';

import { useRef, useState } from 'react';
import { Button, DataTable } from '../../ui';
import { exportDashboard, type AdministrationDashboard } from '../../api';
import { FormErrorAlert } from '../../components/error-alert';
import { formErrors, type FormErrors } from '../../errors';
import { formatNumber, labelOf } from '../../format';
import { PATHS } from '../../paths';
import { useErrorFocus } from '../../submit-focus';

const PENDING_ACTION_LABELS: Record<string, string> = {
  subjectsToReview: 'Sujets à vérifier',
  studentsWithoutSubject: 'Étudiants sans sujet',
  inconsistencies: "Incohérences d'affectation",
  projectsToSchedule: 'Dossiers à programmer',
  reportsExpected: 'Rapports de soutenance attendus',
};

/** Page de chaque action en attente (filtrée quand la page le permet). */
const PENDING_ACTION_LINKS: Record<string, string> = {
  subjectsToReview: PATHS.adminSubjects,
  studentsWithoutSubject: PATHS.adminAssignments({ state: 'unassigned' }),
  inconsistencies: PATHS.adminAssignments(),
  projectsToSchedule: PATHS.adminProjects({ filter: 'complete' }),
  reportsExpected: PATHS.adminDefenses(),
};

const INDICATOR_LABELS: Record<string, string> = {
  students: 'Étudiants concernés',
  teachers: 'Enseignants',
  subjectsProposed: 'Sujets proposés',
  subjectsValidated: 'Sujets validés',
  subjectsPublished: 'Sujets publiés',
  subjectsUnderReview: 'Sujets en vérification',
  subjectsToRevise: 'Sujets à modifier',
  subjectsRejected: 'Sujets refusés',
  applications: 'Candidatures',
  assignedStudents: 'Étudiants affectés',
  pendingStudents: 'Étudiants en attente de réponse',
  studentsWithoutSubject: 'Étudiants sans sujet',
  projectsInProgress: 'Dossiers en cours',
  completeProjects: 'Dossiers complets',
  incompleteProjects: 'Dossiers incomplets',
  defensesScheduled: 'Soutenances programmées',
  defensesHeld: 'Soutenances passées',
  reportsFiled: 'Rapports de soutenance déposés',
  archivedProjects: 'Dossiers archivés',
};

interface CountRow {
  key: string;
  label: string;
  count: number;
}

/**
 * Tableau de bord de la scolarité : actions en attente (chacune mène à sa page), indicateurs de la
 * campagne et leur export Excel (`indicateurs_pfe.xlsx`).
 */
export function AdministrationHome({ dashboard }: { dashboard: AdministrationDashboard }) {
  const actions: CountRow[] = (dashboard.pendingActions ?? []).map(({ code, count }) => ({
    key: code,
    label: labelOf(PENDING_ACTION_LABELS, code),
    count,
  }));
  const indicators: CountRow[] = Object.entries(dashboard.indicators ?? {}).map(([key, count]) => ({
    key,
    label: labelOf(INDICATOR_LABELS, key),
    count,
  }));

  return (
    <>
      <DataTable<CountRow>
        rowHeaders
        caption="Actions en attente"
        columns={[
          {
            key: 'label',
            header: 'Action',
            render: (row) => {
              const href = PENDING_ACTION_LINKS[row.key];
              return href ? <a href={href}>{row.label}</a> : row.label;
            },
          },
          {
            key: 'count',
            header: 'Nombre',
            align: 'right',
            render: (row) => formatNumber(row.count),
          },
        ]}
        rows={actions}
        getRowKey={(row) => row.key}
        emptyMessage="Aucune campagne en cours."
      />
      <DataTable<CountRow>
        rowHeaders
        caption="Indicateurs de la campagne"
        columns={[
          { key: 'label', header: 'Indicateur' },
          {
            key: 'count',
            header: 'Nombre',
            align: 'right',
            render: (row) => formatNumber(row.count),
          },
        ]}
        rows={indicators}
        getRowKey={(row) => row.key}
        emptyMessage="Aucune campagne en cours."
      />
      <IndicatorsExport />
    </>
  );
}

/** Export Excel des indicateurs ; un refus (aucune campagne en cours…) s'affiche au-dessus. */
function IndicatorsExport() {
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Export refusé : focus sur le message (N-2) ; réussi, le bouton garde le focus.
  useErrorFocus(errors, null, errorRef);

  const download = async () => {
    setErrors(null);
    setPending(true);
    try {
      await exportDashboard();
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      {errors && <FormErrorAlert ref={errorRef} errors={errors} title="L'export n'a pas abouti" />}
      <Button variant="secondary" loading={pending} onClick={() => void download()}>
        Exporter les indicateurs
      </Button>
    </>
  );
}
