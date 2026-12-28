'use client';

import { useCallback, useRef, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, Ref, keepRefs } from '../../ui';
import { listMyApplications, withdrawApplication, type Application } from '../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { formErrors, type FormErrors } from '../../errors';
import { APPLICATION_STATUS_LABELS, formatDate, teacherLabel } from '../../format';
import { ScopeNotice } from '../../components/scope-notice';
import { PATHS } from '../../paths';
import { useErrorFocus, useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';

/** Candidatures de l'étudiant dans la campagne en cours (`etudiant/candidatures`), et retrait. */
export function StudentApplicationsPage() {
  const load = useCallback(() => listMyApplications(), []);
  const { state, reload } = useApiData(load);
  const [confirming, setConfirming] = useState<Application | null>(null);
  const [pending, setPending] = useState(false);
  const [withdrawn, setWithdrawn] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const empty = state.status === 'ready' && state.data.data.length === 0;
  // Le bouton « Confirmer le retrait » disparaît (réussite) ou reste (refus) : focus sur le
  // message, confirmation ou erreur (N-2).
  const doneRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useFocusWhen(withdrawn, doneRef);
  useErrorFocus(errors, null, errorRef);

  const askWithdrawal = (application: Application) => {
    setConfirming(application);
    setWithdrawn(null);
    setErrors(null);
  };

  const cancelWithdrawal = () => {
    setConfirming(null);
    setErrors(null);
  };

  const withdraw = async () => {
    if (!confirming) return;
    // Nouvelle tentative : l'erreur de la précédente n'a plus lieu d'être.
    setErrors(null);
    setPending(true);
    try {
      await withdrawApplication(confirming.id);
      setWithdrawn(confirming.subject.ref);
      setConfirming(null);
      reload();
    } catch (error) {
      setErrors(formErrors(error, []));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Mes candidatures"
        description="Dès qu'un encadrant accepte l'une de vos candidatures, les autres candidatures en attente sont retirées automatiquement."
      />
      {withdrawn && (
        <Alert tone="success" ref={doneRef}>
          Votre candidature au sujet {withdrawn} est retirée.
        </Alert>
      )}
      {errors && (
        <FormErrorAlert ref={errorRef} errors={errors} title="Le retrait n'a pas abouti" />
      )}
      {confirming && (
        <Alert
          tone="warning"
          title={`Retirer votre candidature au sujet ${confirming.subject.ref}\u202f?`}
        >
          <p>
            L&apos;encadrant ne verra plus votre candidature. Vous pourrez candidater de nouveau à
            ce sujet tant qu&apos;il reste des places et que les candidatures sont ouvertes.
          </p>
          <Button variant="danger" loading={pending} onClick={() => void withdraw()}>
            Confirmer le retrait
          </Button>{' '}
          <Button variant="ghost" disabled={pending} onClick={cancelWithdrawal}>
            Annuler
          </Button>
        </Alert>
      )}
      {state.status === 'loading' && <p>Chargement des candidatures…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Candidatures indisponibles" />
      )}
      {/* L'avis porte lui-même le lien vers le catalogue (N-8) */}
      {empty && <ScopeNotice title="Vous n'avez envoyé aucune candidature" />}
      {state.status === 'ready' && state.data.data.length > 0 && (
        <DataTable<Application>
          caption="Mes candidatures"
          hideCaption
          columns={[
            {
              key: 'subject',
              header: 'Sujet',
              render: (row) => (
                <>
                  <a href={PATHS.studentSubject(row.subject.ref)}>
                    {keepRefs(row.subject.title ?? row.subject.ref)}
                  </a>{' '}
                  (<Ref>{row.subject.ref}</Ref>)
                </>
              ),
            },
            {
              key: 'supervisor',
              header: 'Encadrant',
              render: (row) => teacherLabel(row.subject.supervisor),
            },
            {
              key: 'createdAt',
              header: 'Envoyée le',
              nowrap: true,
              render: (row) => formatDate(row.createdAt),
            },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => (
                <>
                  {APPLICATION_STATUS_LABELS[row.status]}
                  {row.rejectionReason && row.status !== 'pending' && (
                    <>
                      <br />
                      Motif&nbsp;: {keepRefs(row.rejectionReason)}
                    </>
                  )}
                </>
              ),
            },
            {
              key: 'action',
              header: 'Action',
              render: (row) =>
                row.status === 'pending' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Retirer la candidature au sujet ${row.subject.ref}`}
                    onClick={() => askWithdrawal(row)}
                  >
                    Retirer
                  </Button>
                ),
            },
          ]}
          rows={state.data.data}
          getRowKey={(row) => String(row.id)}
          emptyMessage="Vous n'avez envoyé aucune candidature."
        />
      )}
      {!empty && (
        <p>
          <a href={PATHS.studentSubjects}>Parcourir les sujets</a>
        </p>
      )}
    </>
  );
}
