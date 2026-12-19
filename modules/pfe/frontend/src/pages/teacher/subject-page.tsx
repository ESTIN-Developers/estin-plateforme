'use client';

import { useCallback, useRef, useState } from 'react';
import { Alert, Button, PageHeader, keepRefs, type ModulePageProps } from '../../ui';
import {
  closeSubject,
  deleteSubject,
  getCurrentCampaign,
  getSubject,
  listCatalogDomains,
  listSubjectHistory,
  type Campaign,
  type Subject,
} from '../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { SubjectHistory, SubjectSheet } from '../../components/subject-sheet';
import { formErrors, type FormErrors } from '../../errors';
import { SUBJECT_STATUS_LABELS, formatDate, plural } from '../../format';
import { navigateTo } from '../../navigation';
import { PATHS } from '../../paths';
import { optional, settle } from '../../settle';
import { assignedLabel, isPublished } from '../../subject-labels';
import { useErrorFocus, useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import { SubjectForm } from './subject-form';

/**
 * Sujet de l'enseignant (`enseignant/sujets/:ref`), selon son statut : brouillon (compléter,
 * soumettre, supprimer), à modifier (remarque de la scolarité, resoumettre), soumis ou en
 * vérification (attente), validé (candidatures, clôture), clôturé, refusé (motif). Seul le sujet est
 * indispensable : l'historique, la campagne et les domaines sont facultatifs.
 */
export function TeacherSubjectPage({ params }: ModulePageProps) {
  const ref = params.ref ?? '';
  const load = useCallback(
    () =>
      Promise.all([
        getSubject(ref),
        settle(listSubjectHistory(ref)),
        optional(getCurrentCampaign()),
        optional(listCatalogDomains()),
      ]),
    [ref],
  );
  const { state, reload } = useApiData(load);
  const [closed, setClosed] = useState(false);
  // Clôture faite : le bouton a disparu, focus sur la confirmation (N-2).
  const closedRef = useRef<HTMLDivElement>(null);
  useFocusWhen(closed, closedRef);

  const subject = state.status === 'ready' ? state.data[0] : null;

  return (
    <>
      <PageHeader
        title={subject?.title ?? `Sujet ${ref}`}
        description={
          subject ? `Cote ${ref} · ${SUBJECT_STATUS_LABELS[subject.status]}` : `Cote ${ref}`
        }
      />
      {state.status === 'loading' && <p>Chargement du sujet…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Sujet indisponible" />
      )}
      {closed && (
        <Alert tone="success" ref={closedRef}>
          Le sujet {ref} est clôturé.
        </Alert>
      )}
      {state.status === 'ready' && (
        <>
          <SubjectBody
            subject={state.data[0]}
            campaign={state.data[2]}
            domains={state.data[3]?.data ?? []}
            onClosed={() => {
              setClosed(true);
              reload();
            }}
          />
          <SubjectHistory history={state.data[1]} />
        </>
      )}
      <p>
        <a href={PATHS.teacherSubjects}>Revenir à mes sujets</a>
      </p>
    </>
  );
}

function SubjectBody({
  subject,
  campaign,
  domains,
  onClosed,
}: {
  subject: Subject;
  campaign: Campaign | null;
  domains: string[];
  onClosed: () => void;
}) {
  if (subject.status === 'draft') {
    return (
      <>
        <DraftDeletion subjectRef={subject.ref} />
        <section>
          <h2>Compléter le brouillon</h2>
          <SubjectForm
            subject={subject}
            campaign={campaign}
            domains={domains}
            submitLabel="Soumettre à la scolarité"
            saveLabel="Enregistrer le brouillon"
          />
        </section>
      </>
    );
  }
  if (subject.status === 'changes-requested') {
    const request = subject.changeRequest;
    return (
      <>
        <Alert tone="warning" title="Modifications demandées par la scolarité">
          {request?.remark && <p>{keepRefs(request.remark)}</p>}
          {request?.dueDate && <p>Resoumettez avant le {formatDate(request.dueDate)}.</p>}
        </Alert>
        <section>
          <h2>Modifier le sujet</h2>
          <SubjectForm
            subject={subject}
            campaign={campaign}
            domains={domains}
            submitLabel="Soumettre de nouveau"
            saveLabel="Enregistrer les modifications"
          />
        </section>
      </>
    );
  }
  return (
    <>
      {subject.status === 'rejected' && (
        <Alert tone="warning" title="Sujet refusé par la scolarité">
          {subject.rejectionReason ?? 'La scolarité n’a pas donné de motif.'}
        </Alert>
      )}
      {(subject.status === 'submitted' || subject.status === 'in-review') && (
        <Alert tone="info" title="Le sujet attend la décision de la scolarité">
          Il sera visible des étudiants une fois validé. Vous serez prévenu de la décision par un
          avis.
        </Alert>
      )}
      <SubjectSheet subject={subject} />
      {isPublished(subject) && <ApplicationsPanel subject={subject} onClosed={onClosed} />}
    </>
  );
}

/** Candidatures d'un sujet validé ou clôturé, et clôture d'un sujet validé. */
function ApplicationsPanel({ subject, onClosed }: { subject: Subject; onClosed: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(errors, null, errorRef);

  const close = async () => {
    // Nouvelle tentative : l'erreur de la précédente n'a plus lieu d'être.
    setErrors(null);
    setPending(true);
    try {
      await closeSubject(subject.ref);
      setConfirming(false);
      onClosed();
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(false);
    }
  };

  const cancel = () => {
    setConfirming(false);
    setErrors(null);
  };

  return (
    <section>
      <h2>Candidatures</h2>
      <p>
        {assignedLabel(subject)} ·{' '}
        {plural(subject.applicationCount ?? 0, 'candidature', 'candidatures')} ·{' '}
        {plural(subject.placesLeft ?? 0, 'place restante', 'places restantes')}
      </p>
      <p>
        <a href={PATHS.teacherApplications({ subjectRef: subject.ref })}>Voir les candidatures</a>
      </p>
      {subject.status === 'closed' && (
        <Alert tone="info">
          Le sujet est clôturé&nbsp;: il n&apos;accepte plus de candidature.
        </Alert>
      )}
      {subject.status === 'validated' && (
        <>
          {errors && (
            <FormErrorAlert ref={errorRef} errors={errors} title="La clôture n'a pas abouti" />
          )}
          {confirming ? (
            <Alert tone="warning" title={`Clôturer le sujet ${subject.ref}\u202f?`}>
              <p>
                Le sujet n&apos;acceptera plus de candidature. Les candidatures en attente seront
                refusées et les étudiants prévenus. Les étudiants déjà affectés le restent.
              </p>
              <Button variant="danger" loading={pending} onClick={() => void close()}>
                Confirmer la clôture
              </Button>{' '}
              <Button variant="ghost" disabled={pending} onClick={cancel}>
                Annuler
              </Button>
            </Alert>
          ) : (
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              Clôturer le sujet
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** Suppression d'un brouillon (jamais transmis à la scolarité), après confirmation. */
function DraftDeletion({ subjectRef }: { subjectRef: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(errors, null, errorRef);

  const remove = async () => {
    setErrors(null);
    setPending(true);
    try {
      await deleteSubject(subjectRef);
      // La page change : le bouton reste « Chargement… » jusqu'à la liste.
      navigateTo(PATHS.teacherSubjectsAfter('supprime', subjectRef));
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  };

  const cancel = () => {
    setConfirming(false);
    setErrors(null);
  };

  return (
    <>
      {errors && (
        <FormErrorAlert ref={errorRef} errors={errors} title="La suppression n'a pas abouti" />
      )}
      {confirming ? (
        <Alert tone="warning" title={`Supprimer le brouillon ${subjectRef}\u202f?`}>
          <p>
            Le brouillon n&apos;a jamais été transmis à la scolarité. Sa suppression est définitive.
          </p>
          <Button variant="danger" loading={pending} onClick={() => void remove()}>
            Confirmer la suppression
          </Button>{' '}
          <Button variant="ghost" disabled={pending} onClick={cancel}>
            Annuler
          </Button>
        </Alert>
      ) : (
        <p>
          <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
            Supprimer le brouillon
          </Button>
        </p>
      )}
    </>
  );
}
