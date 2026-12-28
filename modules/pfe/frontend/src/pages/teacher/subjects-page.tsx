'use client';

import { useCallback, useRef } from 'react';
import { Alert, DataTable, PageHeader } from '../../ui';
import { getCurrentCampaign, listMySubjects, type Campaign, type SubjectSummary } from '../../api';
import { LoadErrorAlert } from '../../components/error-alert';
import { EMPTY, SUBJECT_STATUS_LABELS, formatDate, formatNumber, plural } from '../../format';
import { useLocationSearch } from '../../navigation';
import { PATHS, type SubjectOutcome } from '../../paths';
import { optional } from '../../settle';
import { useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import { assignedLabel, countedSubjects, isPublished, proposalsClosed } from '../../subject-labels';

/**
 * Sujets proposés par l'enseignant dans la campagne en cours (`enseignant/sujets`). La campagne
 * (quota, fin des propositions) est facultative : sans elle, la liste s'affiche et l'API dira, à
 * l'enregistrement, si un sujet ne peut plus être proposé.
 */
export function TeacherSubjectsPage() {
  const load = useCallback(
    () => Promise.all([listMySubjects(), optional(getCurrentCampaign())]),
    [],
  );
  const { state } = useApiData(load);
  const campaign = state.status === 'ready' ? state.data[1] : null;

  return (
    <>
      <PageHeader
        title="Mes sujets"
        description={
          campaign
            ? `De ${formatNumber(campaign.minSubjectsPerTeacher)} à ${formatNumber(campaign.maxSubjectsPerTeacher)} sujets par enseignant. Seuls les sujets validés sont visibles des étudiants.`
            : 'Seuls les sujets validés par la scolarité sont visibles des étudiants.'
        }
        actions={
          state.status === 'ready' && (
            <ProposeAction subjects={state.data[0].data} campaign={campaign} />
          )
        }
      />
      <OutcomeAlert campaign={campaign} />
      {state.status === 'loading' && <p>Chargement de vos sujets…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Sujets indisponibles" />
      )}
      {state.status === 'ready' && (
        <SubjectsTable subjects={state.data[0].data} campaign={campaign} />
      )}
    </>
  );
}

/** Action principale : proposer un sujet, ou la raison pour laquelle ce n'est plus possible. */
function ProposeAction({
  subjects,
  campaign,
}: {
  subjects: SubjectSummary[];
  campaign: Campaign | null;
}) {
  const count = countedSubjects(subjects);
  if (campaign && count >= campaign.maxSubjectsPerTeacher) {
    return (
      <p>
        {plural(count, 'sujet', 'sujets')} sur {formatNumber(campaign.maxSubjectsPerTeacher)}, le
        maximum.
      </p>
    );
  }
  if (campaign && proposalsClosed(campaign)) {
    return <p>Propositions closes depuis le {formatDate(campaign.proposalsDeadline)}.</p>;
  }
  return (
    <p>
      <a href={PATHS.teacherNewSubject}>Proposer un sujet</a>
      {campaign && <> (jusqu&apos;au {formatDate(campaign.proposalsDeadline)})</>}
    </p>
  );
}

/** Confirmation d'un enregistrement ou d'une suppression, transmise par l'adresse (`?soumis=…`). */
function OutcomeAlert({ campaign }: { campaign: Campaign | null }) {
  const search = useLocationSearch();
  const outcome = (['soumis', 'brouillon', 'modifie', 'supprime'] as SubjectOutcome[]).find((key) =>
    search?.get(key),
  );
  const ref = outcome ? search?.get(outcome) : null;
  // Arrivée après un enregistrement ou une suppression : le focus va à la confirmation (N-2).
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusWhen(outcome && ref, alertRef);
  if (!outcome || !ref) return null;
  if (outcome === 'soumis') {
    return (
      <Alert tone="success" title={`Le sujet ${ref} est transmis à la scolarité`} ref={alertRef}>
        Vous serez prévenu de sa décision par un avis&nbsp;: validation, demande de modifications ou
        refus motivé.
      </Alert>
    );
  }
  if (outcome === 'brouillon') {
    return (
      <Alert tone="success" title={`Le brouillon ${ref} est enregistré`} ref={alertRef}>
        Il n&apos;est pas encore transmis à la scolarité.{' '}
        {campaign
          ? `Soumettez-le au plus tard le ${formatDate(campaign.proposalsDeadline)}.`
          : 'Soumettez-le avant la fin des propositions.'}
      </Alert>
    );
  }
  if (outcome === 'modifie') {
    return (
      <Alert
        tone="success"
        title={`Les modifications du sujet ${ref} sont enregistrées`}
        ref={alertRef}
      >
        Le sujet n&apos;est pas encore transmis de nouveau à la scolarité&nbsp;: soumettez-le avant
        la date limite qu&apos;elle a fixée.
      </Alert>
    );
  }
  return (
    <Alert tone="success" title={`Le brouillon ${ref} est supprimé`} ref={alertRef}>
      Il n&apos;avait jamais été transmis à la scolarité.
    </Alert>
  );
}

function SubjectsTable({
  subjects,
  campaign,
}: {
  subjects: SubjectSummary[];
  campaign: Campaign | null;
}) {
  return (
    <DataTable<SubjectSummary>
      caption="Mes sujets"
      hideCaption
      columns={[
        { key: 'ref', header: 'Cote', nowrap: true },
        {
          key: 'title',
          header: 'Sujet',
          render: (row) => <a href={PATHS.teacherSubject(row.ref)}>{row.title ?? 'Sans titre'}</a>,
        },
        { key: 'domain', header: 'Domaine', render: (row) => row.domain ?? EMPTY },
        { key: 'status', header: 'Statut', render: (row) => SUBJECT_STATUS_LABELS[row.status] },
        { key: 'places', header: 'Affectés', align: 'right', render: assignedLabel },
        {
          key: 'applications',
          header: 'Candidatures',
          align: 'right',
          render: (row) =>
            isPublished(row) ? (
              <a href={PATHS.teacherApplications({ subjectRef: row.ref })}>
                {plural(row.applicationCount ?? 0, 'candidature', 'candidatures')}
              </a>
            ) : (
              EMPTY
            ),
        },
        { key: 'action', header: 'Action', render: actionLink },
      ]}
      rows={subjects}
      getRowKey={(row) => row.ref}
      emptyMessage={
        campaign && proposalsClosed(campaign)
          ? `Vous n'avez proposé aucun sujet. Les propositions sont closes depuis le ${formatDate(campaign.proposalsDeadline)}.`
          : "Vous n'avez proposé aucun sujet. Un sujet peut être enregistré en brouillon et soumis plus tard."
      }
    />
  );
}

/** Ce que l'enseignant doit faire du sujet : le compléter (brouillon) ou le modifier. */
function actionLink(subject: SubjectSummary) {
  if (subject.status === 'draft') {
    return (
      <a
        href={PATHS.teacherSubject(subject.ref)}
        aria-label={`Compléter et soumettre le sujet ${subject.ref}`}
      >
        Compléter et soumettre
      </a>
    );
  }
  if (subject.status === 'changes-requested') {
    return (
      <a href={PATHS.teacherSubject(subject.ref)} aria-label={`Modifier le sujet ${subject.ref}`}>
        Modifier le sujet
      </a>
    );
  }
  return null;
}
