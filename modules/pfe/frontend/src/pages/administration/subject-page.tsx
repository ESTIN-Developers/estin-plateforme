'use client';

import { useCallback, useRef, useState } from 'react';
import { Alert, PageHeader, keepRefs, type ModulePageProps } from '../../ui';
import {
  getSubject,
  listSubjectChecks,
  listSubjectHistory,
  listSubjectsForReview,
  type Check,
  type DataList,
  type Subject,
  type SubjectSummary,
} from '../../api';
import { ChecksTable } from '../../components/checks-table';
import { LoadErrorAlert } from '../../components/error-alert';
import { SubjectHistory, SubjectSheet } from '../../components/subject-sheet';
import { SUBJECT_STATUS_LABELS, formatDate, nameLabel, plural } from '../../format';
import { PATHS } from '../../paths';
import { optional, settle, type Settled } from '../../settle';
import { assignedLabel, isPublished } from '../../subject-labels';
import { useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import { SUBJECT_CHECK_LABELS } from './labels';
import { SubjectDecision } from './subject-decision';

/** Statuts sur lesquels la scolarité décide (validation, modifications, refus). */
const DECIDABLE = new Set<Subject['status']>(['submitted', 'in-review']);

/**
 * Examen d'un sujet par la scolarité (`administration/sujets/:ref`) : fiche, contrôles automatiques,
 * décision, historique. Seul le sujet est indispensable : contrôles, historique et sujet suivant à
 * vérifier sont facultatifs.
 */
export function AdminSubjectPage({ params }: ModulePageProps) {
  const ref = params.ref ?? '';
  const load = useCallback(
    () =>
      Promise.all([
        getSubject(ref),
        settle(listSubjectChecks(ref)),
        settle(listSubjectHistory(ref)),
        optional(listSubjectsForReview({ tab: 'to-review', pageSize: 2 })),
      ]),
    [ref],
  );
  const { state, reload } = useApiData(load);
  // Message de la dernière décision, effacé dès qu'une autre commence.
  const [done, setDone] = useState<string | null>(null);
  // Décision enregistrée : focus sur sa confirmation (N-2).
  const doneRef = useRef<HTMLDivElement>(null);
  useFocusWhen(done, doneRef);

  const subject = state.status === 'ready' ? state.data[0] : null;

  return (
    <>
      <PageHeader
        title={subject?.title ?? `Sujet ${ref}`}
        description={
          subject
            ? `Cote ${ref} · Proposé par ${nameLabel(subject.supervisor)} · ${SUBJECT_STATUS_LABELS[subject.status]}`
            : `Cote ${ref}`
        }
      />
      {state.status === 'loading' && <p>Chargement du sujet…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Sujet indisponible" />
      )}
      {done && (
        <Alert tone="success" ref={doneRef}>
          {done}
        </Alert>
      )}
      {state.status === 'ready' && (
        <>
          <SubjectSheet subject={state.data[0]} />
          <section>
            <h2>Décision</h2>
            <DecisionBody
              subject={state.data[0]}
              checks={state.data[1]}
              next={nextToReview(state.data[3]?.data ?? [], ref)}
              onStart={() => setDone(null)}
              onDecided={(message) => {
                setDone(message);
                reload();
              }}
            />
          </section>
          <SubjectHistory history={state.data[2]} />
        </>
      )}
      <p>
        <a href={PATHS.adminSubjects}>Revenir aux sujets proposés</a>
      </p>
    </>
  );
}

/** Autre sujet de l'onglet « À vérifier », s'il y en a un. */
const nextToReview = (subjects: SubjectSummary[], ref: string) =>
  subjects.find((candidate) => candidate.ref !== ref) ?? null;

function DecisionBody({
  subject,
  checks,
  next,
  onStart,
  onDecided,
}: {
  subject: Subject;
  checks: Settled<DataList<Check>>;
  next: SubjectSummary | null;
  onStart: () => void;
  onDecided: (message: string) => void;
}) {
  const nextLink = next && (
    <p>
      <a href={PATHS.adminSubject(next.ref)}>Sujet suivant à vérifier</a>
    </p>
  );

  if (DECIDABLE.has(subject.status)) {
    return (
      <>
        <p>
          Vérifiez la pertinence, la conformité au règlement et l&apos;absence de doublon avec un
          sujet déjà validé.
        </p>
        {checks.ok ? (
          <ChecksTable
            caption="Contrôles automatiques"
            checks={checks.value.data}
            labels={SUBJECT_CHECK_LABELS}
            failLabel="À vérifier"
          />
        ) : (
          <LoadErrorAlert error={checks.error} title="Contrôles indisponibles" />
        )}
        <SubjectDecision subject={subject} onStart={onStart} onDecided={onDecided} />
      </>
    );
  }
  if (isPublished(subject)) {
    return (
      <>
        <Alert tone="success" title={`Le sujet ${subject.ref} est publié`}>
          {assignedLabel(subject)} ·{' '}
          {plural(subject.applicationCount ?? 0, 'candidature', 'candidatures')}
          {subject.status === 'closed' && ' · sujet clôturé'}.
        </Alert>
        {nextLink}
      </>
    );
  }
  if (subject.status === 'changes-requested') {
    const request = subject.changeRequest;
    return (
      <>
        <Alert tone="warning" title="Modifications demandées à l'enseignant">
          {request?.remark && <p>{keepRefs(request.remark)}</p>}
          {request?.dueDate && <p>À resoumettre avant le {formatDate(request.dueDate)}.</p>}
        </Alert>
        {nextLink}
      </>
    );
  }
  if (subject.status === 'rejected') {
    return (
      <>
        <Alert tone="warning" title="Sujet refusé">
          {subject.rejectionReason ?? "Aucun motif n'est enregistré."}
        </Alert>
        {nextLink}
      </>
    );
  }
  return <p>Le sujet est encore un brouillon de l&apos;enseignant.</p>;
}
