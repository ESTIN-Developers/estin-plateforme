import { Alert, DataTable, keepRefs } from '../../ui';
import type { Application, StudentDashboard } from '../../api';
import {
  APPLICATION_STATUS_LABELS,
  CAMPAIGN_PHASE_LABELS,
  campaignYears,
  formatDate,
  teacherLabel,
} from '../../format';
import { MaximumApplications, ScopeNotice } from '../../components/scope-notice';
import { PATHS } from '../../paths';

interface CalendarRow {
  step: string;
  date: string;
}

/**
 * Tableau de bord de l'étudiant : calendrier, affectation et candidatures de la campagne en cours.
 * Sans candidature ni affectation (aucune donnée PFE, par exemple un étudiant qui n'est pas en
 * dernière année) : un avis neutre à la place d'un tableau vide.
 *
 * Le maximum de candidatures en attente est dit exactement à l'étudiant qui peut candidater
 * (`canApply` de l'API, N-4 : dernière année, non affecté, candidatures ouvertes), qu'il ait déjà
 * candidaté ou non.
 */
export function StudentHome({ dashboard }: { dashboard: StudentDashboard }) {
  const { campaign, applications = [], assignment } = dashboard;
  const nothing = !assignment && applications.length === 0;
  const canApply = dashboard.canApply === true;

  return (
    <>
      {campaign ? (
        <>
          <DataTable<CalendarRow>
            caption={`Calendrier de la campagne ${campaignYears(campaign.year)}`}
            rowHeaders
            columns={[
              { key: 'step', header: 'Étape' },
              { key: 'date', header: 'Date' },
            ]}
            rows={[
              { step: 'Publication des sujets', date: formatDate(campaign.subjectsPublication) },
              {
                step: 'Ouverture des candidatures',
                date: formatDate(campaign.applicationsOpening),
              },
              { step: 'Clôture des candidatures', date: formatDate(campaign.applicationsClosing) },
            ]}
            getRowKey={(row) => row.step}
          />
          {(campaign.currentPhase || canApply) && (
            <p>
              {campaign.currentPhase &&
                `Étape en cours\u00a0: ${CAMPAIGN_PHASE_LABELS[campaign.currentPhase]}. `}
              {canApply && <MaximumApplications campaign={campaign} />}
            </p>
          )}
        </>
      ) : (
        <Alert tone="info" title="Aucune campagne en cours">
          Aucune campagne PFE n&apos;est ouverte pour l&apos;instant.
        </Alert>
      )}

      {assignment && (
        <Alert tone="success" title={`Vous êtes affecté au sujet ${assignment.subjectRef}`}>
          <a href={PATHS.studentProject}>Voir mon PFE</a>
        </Alert>
      )}
      {!assignment && !nothing && (
        <p>Vous n&apos;êtes affecté à aucun sujet pour l&apos;instant.</p>
      )}
      {nothing && campaign && (
        <ScopeNotice title="Aucune candidature ni affectation">
          <p>
            Vous n&apos;avez envoyé aucune candidature et n&apos;êtes affecté à aucun sujet pour
            cette campagne.
          </p>
        </ScopeNotice>
      )}

      {!nothing && (
        <DataTable<Application>
          caption="Mes candidatures"
          columns={[
            { key: 'ref', header: 'Cote', nowrap: true, render: (row) => row.subject.ref },
            {
              key: 'title',
              header: 'Sujet',
              render: (row) => (
                <a href={PATHS.studentSubject(row.subject.ref)}>
                  {keepRefs(row.subject.title ?? row.subject.ref)}
                </a>
              ),
            },
            {
              key: 'supervisor',
              header: 'Encadrant',
              render: (row) => teacherLabel(row.subject.supervisor),
            },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => APPLICATION_STATUS_LABELS[row.status],
            },
          ]}
          rows={applications}
          getRowKey={(row) => String(row.id)}
          emptyMessage="Vous n'avez envoyé aucune candidature."
        />
      )}
    </>
  );
}
