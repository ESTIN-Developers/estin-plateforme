'use client';

import { freePlaces } from '../assignments/places';
import type { Assignment } from '../assignments/types';
import { combine } from '../lib/combine';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import type { Subject, SubjectQuota } from '../subjects/types';
import { EmptyState } from '../ui/empty-state';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { ReceivedApplications } from './received-applications';
import type { Application } from './types';

/** Côté encadrant de la fiche d'un sujet publié : places et candidatures. */
export function SupervisorSection({
  session,
  subject,
  onDone,
}: {
  session: Session;
  subject: Subject;
  onDone: (message: string) => void;
}) {
  const applications = useApi<List<Application>>(apiPath(`/applications?subjectId=${subject.id}`));
  const assignments = useApi<List<Assignment>>(apiPath('/assignments'));
  const quota = useApi<SubjectQuota>(apiPath('/subjects/quota'));
  const data = combine({ applications, assignments, quota });
  const done = (message: string) => {
    data.reload();
    onDone(message);
  };

  return (
    <Loaded resource={data}>
      {({ applications, assignments, quota }) =>
        // L'API ne rend que les candidatures et affectations de l'année en cours.
        subject.academicYear === quota.academicYear && (
          <section className={styles.section}>
            <h2>Candidatures</h2>
            <p>
              Places libres : {freePlaces(subject, assignments.items)} sur {subject.capacity}
            </p>
            {applications.items.length === 0 ? (
              <EmptyState>Aucune candidature pour ce sujet.</EmptyState>
            ) : (
              <ReceivedApplications
                session={session}
                applications={applications.items}
                subjects={[subject]}
                assignments={assignments.items}
                onDone={done}
              />
            )}
          </section>
        )
      }
    </Loaded>
  );
}
