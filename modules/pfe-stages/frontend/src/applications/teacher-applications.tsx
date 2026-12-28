'use client';

import { PageHeader } from '@estin/shell-ui';
import type { Assignment } from '../assignments/types';
import { combine } from '../lib/combine';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import type { Subject } from '../subjects/types';
import { EmptyState } from '../ui/empty-state';
import { Loaded } from '../ui/page-states';
import { useNotice } from '../ui/use-notice';
import { ReceivedApplications } from './received-applications';
import type { Application } from './types';

export function TeacherApplications({ session }: { session: Session }) {
  const applications = useApi<List<Application>>(apiPath('/applications'));
  const subjects = useApi<List<Subject>>(apiPath('/subjects'));
  const assignments = useApi<List<Assignment>>(apiPath('/assignments'));
  const data = combine({ applications, subjects, assignments });
  const { notice, announce } = useNotice();
  return (
    <>
      <PageHeader
        title="Candidatures"
        description="Les candidatures reçues cette année sur vos sujets."
      />
      {notice}
      <Loaded resource={data}>
        {({ applications, subjects, assignments }) =>
          applications.items.length === 0 ? (
            <EmptyState>
              Aucune candidature. Elles apparaîtront ici dès qu’un étudiant candidatera à l’un de
              vos sujets validés.
            </EmptyState>
          ) : (
            <ReceivedApplications
              session={session}
              applications={applications.items}
              subjects={subjects.items}
              assignments={assignments.items}
              bySubject
              onDone={(message) => {
                announce(message);
                data.reload();
              }}
            />
          )
        }
      </Loaded>
    </>
  );
}
