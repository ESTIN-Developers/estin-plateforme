'use client';

import { PageHeader } from '@estin/shell-ui';
import { PendingApplicationsTask } from '../applications/pending-task';
import { DefenseTasks } from '../defenses/home-tasks';
import { PendingInternships } from '../internships/home-task';
import { countOf } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, isStudent, isTeacher, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { isPending } from '../subjects/rules';
import type { Subject, SubjectQuota, SubjectStatus } from '../subjects/types';
import { LinkButton } from '../ui/link-button';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';

function TeacherTasks() {
  const subjects = useApi<List<Subject>>(apiPath('/subjects'));
  const quota = useApi<SubjectQuota>(apiPath('/subjects/quota'));
  return (
    <section className={styles.section}>
      <h2>Vos sujets</h2>
      <Loaded resource={quota}>
        {({ used, limit }) => (
          <Loaded resource={subjects}>
            {({ items }) => {
              const having = (...statuses: SubjectStatus[]) =>
                items.filter((subject) => statuses.includes(subject.status)).length;
              const returned = having('changes_requested');
              const drafts = having('draft');
              const pending = having('submitted', 'in_review');
              return (
                <ul>
                  {returned > 0 && (
                    <li>{countOf(returned, 'sujet')} à corriger puis soumettre à nouveau.</li>
                  )}
                  {drafts > 0 && <li>{countOf(drafts, 'brouillon')} à terminer et soumettre.</li>}
                  {pending > 0 && <li>{countOf(pending, 'sujet')} en attente de la scolarité.</li>}
                  <li>
                    Sujets soumis cette année : {used} sur {limit}.
                  </li>
                </ul>
              );
            }}
          </Loaded>
        )}
      </Loaded>
      <LinkButton to="/sujets">Voir mes sujets</LinkButton>
    </section>
  );
}

function OfficeTasks() {
  const subjects = useApi<List<Subject>>(apiPath('/subjects'));
  return (
    <section className={styles.section}>
      <h2>À traiter</h2>
      <Loaded resource={subjects}>
        {({ items }) => {
          const pending = items.filter((subject) => isPending(subject.status)).length;
          return (
            <p>
              {pending === 0
                ? 'Aucun sujet n’attend votre décision.'
                : `Sujets en attente de votre décision : ${pending}.`}
            </p>
          );
        }}
      </Loaded>
      <LinkButton to="/sujets">Examiner les sujets</LinkButton>
    </section>
  );
}

function Tasks({ session, unreadCount }: { session: Session; unreadCount: number }) {
  return (
    <>
      <PageHeader
        title="PFE et stages"
        description="Les projets de fin d’études, de la proposition des sujets à l’archivage."
      />
      {unreadCount > 0 && (
        <p>
          <a href={pagePath('/avis')}>{countOf(unreadCount, 'avis non lu', 'avis non lus')}</a>
        </p>
      )}
      {isAdmin(session) && <OfficeTasks />}
      {isTeacher(session) && <PendingApplicationsTask />}
      {isAdmin(session) && <PendingInternships />}
      {isTeacher(session) && <TeacherTasks />}
      {isStudent(session) && (
        <section className={styles.section}>
          <h2>Choisir un sujet</h2>
          <p>Consultez les sujets validés et ouverts à votre spécialité.</p>
          <LinkButton to="/sujets">Voir les sujets</LinkButton>
        </section>
      )}
      <DefenseTasks session={session} />
    </>
  );
}

export function HomePage() {
  return (
    <Screen section="">
      {(session, inbox) => <Tasks session={session} unreadCount={inbox.data?.unreadCount ?? 0} />}
    </Screen>
  );
}
