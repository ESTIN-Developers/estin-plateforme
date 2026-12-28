'use client';

import { PageHeader } from '@estin/shell-ui';
import type { Application } from '../applications/types';
import type { Defense } from '../defenses/types';
import type { PfeFile } from '../files/types';
import type { Internship } from '../internships/types';
import { combine } from '../lib/combine';
import { apiPath } from '../lib/paths';
import { isAdmin, isTeacher, type Session } from '../lib/session';
import { useApi, type List, type Resource } from '../lib/use-api';
import type { Subject } from '../subjects/types';
import { EmptyState } from '../ui/empty-state';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { TaskList, type Task } from '../ui/task-list';
import styles from '../ui/ui.module.css';
import { inboxTasks, officeTasks, studentTasks, teacherTasks } from './home-tasks';

function ToDo<T>({
  resource,
  tasksOf,
  unread,
}: {
  resource: Resource<T>;
  tasksOf: (data: T) => Task[];
  unread: number;
}) {
  return (
    <Loaded resource={resource}>
      {(data) => {
        const tasks = [...tasksOf(data), ...inboxTasks(unread)];
        return tasks.length > 0 ? (
          <TaskList tasks={tasks} />
        ) : (
          <EmptyState>Rien n’attend une action de votre part.</EmptyState>
        );
      }}
    </Loaded>
  );
}

function StudentHome({ unread }: { unread: number }) {
  const resource = combine({
    applications: useApi<List<Application>>(apiPath('/applications')),
    files: useApi<List<PfeFile>>(apiPath('/files')),
    internships: useApi<List<Internship>>(apiPath('/internships')),
    defenses: useApi<List<Defense>>(apiPath('/defenses')),
  });
  return <ToDo resource={resource} tasksOf={studentTasks} unread={unread} />;
}

function TeacherHome({ personId, unread }: { personId: string; unread: number }) {
  const resource = combine({
    pendingApplications: useApi<List<Application>>(apiPath('/applications?status=pending')),
    subjects: useApi<List<Subject>>(apiPath('/subjects')),
    files: useApi<List<PfeFile>>(apiPath('/files')),
    defenses: useApi<List<Defense>>(apiPath('/defenses')),
  });
  return (
    <ToDo resource={resource} tasksOf={(data) => teacherTasks(personId, data)} unread={unread} />
  );
}

function OfficeHome({ unread }: { unread: number }) {
  const resource = combine({
    subjects: useApi<List<Subject>>(apiPath('/subjects')),
    submittedInternships: useApi<List<Internship>>(apiPath('/internships?status=submitted')),
    files: useApi<List<PfeFile>>(apiPath('/files')),
    defenses: useApi<List<Defense>>(apiPath('/defenses')),
  });
  return <ToDo resource={resource} tasksOf={officeTasks} unread={unread} />;
}

function homeOf(session: Session, unread: number) {
  if (isAdmin(session)) return <OfficeHome unread={unread} />;
  if (isTeacher(session)) return <TeacherHome personId={session.personId} unread={unread} />;
  return <StudentHome unread={unread} />;
}

export function HomePage() {
  return (
    <Screen section="">
      {(session, inbox) => (
        <>
          <PageHeader
            title="PFE et stages"
            description="Les projets de fin d’études, de la proposition des sujets à l’archivage."
          />
          <section className={styles.section}>
            <h2>À faire</h2>
            {homeOf(session, inbox.data?.unreadCount ?? 0)}
          </section>
        </>
      )}
    </Screen>
  );
}
