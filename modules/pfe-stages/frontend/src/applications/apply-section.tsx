'use client';

import { formatDate } from '../lib/format';
import { pagePath } from '../lib/paths';
import type { Subject } from '../subjects/types';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { ApplyForm } from './apply-form';
import { rejectionReason } from './labels';
import { applicationObstacle } from './rules';
import { ApplicationStatusBadge } from './status-badge';
import type { Application } from './types';
import { useStudentApplications } from './use-student-applications';
import { WithdrawButton } from './withdraw-button';

const myApplications = <a href={pagePath('/candidatures')}>Voir mes candidatures</a>;

function OwnApplication({
  application,
  onDone,
}: {
  application: Application;
  onDone: (message: string) => void;
}) {
  const reason = rejectionReason(application, 'student');
  return (
    <>
      <p>
        <ApplicationStatusBadge status={application.status} /> Envoyée le{' '}
        {formatDate(application.createdAt)}.
      </p>
      {reason && <p className={styles.text}>Motif : {reason}</p>}
      <p>
        {application.status === 'withdrawn'
          ? 'Vous avez retiré cette candidature : vous ne pouvez pas en envoyer une autre à ce sujet.'
          : 'Vous avez déjà candidaté à ce sujet.'}
      </p>
      {application.status === 'pending' && (
        <div className={styles.actions}>
          <WithdrawButton application={application} onDone={onDone} />
        </div>
      )}
      {myApplications}
    </>
  );
}

/** Côté étudiant de la fiche d'un sujet : candidater, ou pourquoi ce n'est pas possible. */
export function ApplySection({
  subject,
  onDone,
}: {
  subject: Subject;
  onDone: (message: string) => void;
}) {
  const mine = useStudentApplications();
  const done = (message: string) => {
    mine.reload();
    onDone(message);
  };
  return (
    <section className={styles.section}>
      <h2>Candidature</h2>
      <Loaded resource={mine}>
        {({ applications, assignments, settings }) => {
          const assignment = assignments.items.find((item) => item.status === 'active');
          const application = applications.items.find((item) => item.subjectId === subject.id);
          if (assignment?.subjectId === subject.id) {
            return <p>Vous êtes affecté à ce sujet.</p>;
          }
          if (application) return <OwnApplication application={application} onDone={done} />;
          const obstacle = applicationObstacle(subject, {
            applications: applications.items,
            assignment,
            maxApplications: settings.maxApplications,
          });
          if (!obstacle) return <ApplyForm subjectId={subject.id} onDone={done} />;
          return (
            <>
              <p>{obstacle}</p>
              {myApplications}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}
