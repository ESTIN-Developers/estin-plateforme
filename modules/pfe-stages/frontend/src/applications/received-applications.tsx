'use client';

import { useId, useState } from 'react';
import { Button, apiSend } from '@estin/shell-ui';
import { freePlaces } from '../assignments/places';
import type { Assignment } from '../assignments/types';
import { formatDate } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useNames } from '../lib/use-names';
import { useSubmit } from '../lib/use-submit';
import type { Subject } from '../subjects/types';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { EmptyState } from '../ui/empty-state';
import { TextArea } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import { useApplicationFilters } from './filters';
import { rejectionReason } from './labels';
import { pendingCount } from './rules';
import { ApplicationStatusBadge } from './status-badge';
import type { Application } from './types';

interface Decision {
  kind: 'acceptance' | 'rejection';
  application: Application;
}

/** Candidatures reçues par un encadrant, avec ses décisions : accepter (affecter) ou refuser. */
export function ReceivedApplications({
  session,
  applications,
  subjects,
  assignments,
  bySubject = false,
  onDone,
}: {
  session: Session;
  applications: Application[];
  subjects: Pick<Subject, 'id' | 'capacity'>[];
  assignments: Assignment[];
  /** Plusieurs sujets : filtre par sujet, et chaque candidature dit le sien. */
  bySubject?: boolean;
  onDone: (message: string) => void;
}) {
  const [decision, setDecision] = useState<Decision>();
  const [reason, setReason] = useState('');
  const sending = useSubmit();
  const listId = useId();
  // Ce qui attend une décision d'abord.
  const { fields, rows, status } = useApplicationFilters(applications, {
    initialStatus: pendingCount(applications) > 0 ? 'pending' : '',
    bySubject,
  });
  const name = useNames(
    session,
    applications.map((application) => application.studentId),
  );

  const placesOf = (application: Application) => {
    const subject = subjects.find((item) => item.id === application.subjectId);
    return subject && { free: freePlaces(subject, assignments), capacity: subject.capacity };
  };
  const chosen = decision?.application;
  const student = chosen ? name(chosen.studentId) : '';
  const rejecting = decision?.kind === 'rejection';

  const open = (next: Decision) => {
    setReason('');
    setDecision(next);
  };

  const confirm = ({ kind, application }: Decision) =>
    void sending.run(
      () =>
        kind === 'acceptance'
          ? apiSend('POST', apiPath('/assignments'), { applicationId: application.id })
          : apiSend('POST', apiPath(`/applications/${application.id}/rejection`), { reason }),
      () => {
        setDecision(undefined);
        onDone(
          kind === 'acceptance'
            ? `${name(application.studentId)} est affecté à « ${application.subjectTitle} ».`
            : 'Candidature refusée.',
        );
      },
    );

  return (
    <>
      {fields}
      {rows.length === 0 ? (
        <EmptyState>
          {status === 'pending'
            ? 'Aucune candidature en attente.'
            : 'Aucune candidature ne correspond à ces filtres.'}
        </EmptyState>
      ) : (
        <ul className={styles.list}>
          {rows.map((application) => {
            const applicant = name(application.studentId);
            const places = application.status === 'pending' ? placesOf(application) : undefined;
            const full = places?.free === 0;
            const fullId = `${listId}-${application.id}`;
            const about = bySubject ? ` à « ${application.subjectTitle} »` : '';
            const why = rejectionReason(application, 'staff');
            return (
              <li key={application.id}>
                <p>
                  <ApplicationStatusBadge status={application.status} />{' '}
                  <strong>{applicant}</strong>
                </p>
                {bySubject && (
                  <p>
                    <a href={pagePath(`/sujets/${application.subjectId}`)}>
                      {application.subjectTitle}
                    </a>
                  </p>
                )}
                <p className={styles.muted}>Reçue le {formatDate(application.createdAt)}</p>
                <p className={styles.text}>{application.motivation}</p>
                {why && <p className={styles.muted}>Motif du refus : {why}</p>}
                {bySubject && places && !full && (
                  <p className={styles.muted}>
                    Places libres : {places.free} sur {places.capacity}
                  </p>
                )}
                {full && (
                  <p id={fullId} className={styles.muted}>
                    Toutes les places sont prises : vous ne pouvez plus accepter d’étudiant.
                  </p>
                )}
                {application.status === 'pending' && (
                  <div className={styles.actions}>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={full}
                      aria-describedby={full ? fullId : undefined}
                      aria-label={`Accepter la candidature de ${applicant}${about}`}
                      onClick={() => open({ kind: 'acceptance', application })}
                    >
                      Accepter
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Refuser la candidature de ${applicant}${about}`}
                      onClick={() => open({ kind: 'rejection', application })}
                    >
                      Refuser
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={decision !== undefined}
        title={
          rejecting
            ? `Refuser la candidature de ${student} ?`
            : `Affecter ${student} à « ${chosen?.subjectTitle ?? ''} » ?`
        }
        confirmLabel={rejecting ? 'Refuser la candidature' : 'Affecter l’étudiant'}
        danger={rejecting}
        submission={sending}
        onConfirm={() => decision && confirm(decision)}
        onClose={() => setDecision(undefined)}
      >
        {rejecting ? (
          <TextArea
            label="Motif (facultatif)"
            name="reason"
            hint="L’étudiant le lira. 2 000 caractères au maximum."
            maxLength={2000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            error={sending.fieldError('reason')}
          />
        ) : (
          <>
            <p>
              La candidature est acceptée et l’étudiant est affecté à ce sujet. Ses autres
              candidatures en attente seront refusées.
            </p>
            {chosen && placesOf(chosen)?.free === 1 && (
              <p>
                C’est la dernière place : le sujet sera complet et les autres candidatures en
                attente sur ce sujet seront refusées.
              </p>
            )}
          </>
        )}
      </ConfirmDialog>
    </>
  );
}
