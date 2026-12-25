'use client';

import { PageHeader } from '@estin/shell-ui';
import type { Assignment } from '../assignments/types';
import { countOf, formatDate } from '../lib/format';
import { pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useNames } from '../lib/use-names';
import { EmptyState } from '../ui/empty-state';
import { LinkButton } from '../ui/link-button';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { rejectionReason } from './labels';
import { pendingCount } from './rules';
import { ApplicationStatusBadge } from './status-badge';
import type { Application } from './types';
import { useStudentApplications } from './use-student-applications';
import { WithdrawButton } from './withdraw-button';

const subjectLink = ({ subjectId, subjectTitle }: { subjectId: string; subjectTitle: string }) => (
  <a href={pagePath(`/sujets/${subjectId}`)}>{subjectTitle}</a>
);

function CurrentAssignment({
  assignment,
  supervisor,
}: {
  assignment: Assignment | undefined;
  supervisor: string;
}) {
  return (
    <section className={styles.section}>
      <h2>Votre affectation</h2>
      {assignment ? (
        <>
          <p>{subjectLink(assignment)}</p>
          <p>
            Encadrant : {supervisor}. Affecté le {formatDate(assignment.createdAt)}.
          </p>
          {assignment.reason && (
            <p className={styles.text}>Motif du changement : {assignment.reason}</p>
          )}
        </>
      ) : (
        <p>
          Vous n’avez pas encore d’affectation. Elle apparaîtra ici dès qu’un encadrant acceptera
          l’une de vos candidatures.
        </p>
      )}
    </section>
  );
}

function SentApplications({
  applications,
  name,
  onDone,
}: {
  applications: Application[];
  name: (id: string) => string;
  onDone: (message: string) => void;
}) {
  return (
    <ul className={styles.list}>
      {applications.map((application) => {
        const reason = rejectionReason(application, 'student');
        return (
          <li key={application.id}>
            <p>
              <ApplicationStatusBadge status={application.status} /> {subjectLink(application)}
            </p>
            <p className={styles.muted}>
              Encadrant : {name(application.supervisorId)}. Envoyée le{' '}
              {formatDate(application.createdAt)}
              {application.decidedAt && `, décision le ${formatDate(application.decidedAt)}`}.
            </p>
            {reason && <p className={styles.text}>Motif : {reason}</p>}
            <details>
              <summary>Votre message</summary>
              <p className={styles.text}>{application.motivation}</p>
            </details>
            {application.status === 'pending' && (
              <WithdrawButton application={application} onDone={onDone} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Follow({
  session,
  applications,
  assignments,
  maxApplications,
  onDone,
}: {
  session: Session;
  applications: Application[];
  assignments: Assignment[];
  maxApplications: number | null;
  onDone: (message: string) => void;
}) {
  const current = assignments.find((assignment) => assignment.status === 'active');
  const cancelled = assignments.filter((assignment) => assignment.status === 'cancelled');
  const name = useNames(
    session,
    [...applications, ...assignments].map((item) => item.supervisorId),
  );
  return (
    <>
      <CurrentAssignment
        assignment={current}
        supervisor={current ? name(current.supervisorId) : ''}
      />
      <section className={styles.section}>
        <h2>Candidatures envoyées</h2>
        {maxApplications !== null && !current && (
          <p>
            En attente : {pendingCount(applications)} sur{' '}
            {countOf(maxApplications, 'candidature permise', 'candidatures permises')}.
          </p>
        )}
        {applications.length === 0 ? (
          <>
            <EmptyState>Aucune candidature envoyée.</EmptyState>
            {!current && <LinkButton to="/sujets">Voir les sujets</LinkButton>}
          </>
        ) : (
          <SentApplications applications={applications} name={name} onDone={onDone} />
        )}
      </section>
      {cancelled.length > 0 && (
        <section className={styles.section}>
          <h2>Affectations annulées</h2>
          <ul className={styles.list}>
            {cancelled.map((assignment) => (
              <li key={assignment.id}>
                <p>{subjectLink(assignment)}</p>
                {assignment.cancelledAt && (
                  <p className={styles.muted}>Annulée le {formatDate(assignment.cancelledAt)}</p>
                )}
                {assignment.reason && <p className={styles.text}>Motif : {assignment.reason}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function StudentApplications({ session }: { session: Session }) {
  const mine = useStudentApplications();
  const { notice, announce } = useNotice();
  return (
    <>
      <PageHeader
        title="Mes candidatures"
        description="Suivez vos candidatures et votre affectation."
      />
      {notice}
      <Loaded resource={mine}>
        {({ applications, assignments, settings }) => (
          <Follow
            session={session}
            applications={applications.items}
            assignments={assignments.items}
            maxApplications={settings.maxApplications}
            onDone={(message) => {
              announce(message);
              mine.reload();
            }}
          />
        )}
      </Loaded>
    </>
  );
}
