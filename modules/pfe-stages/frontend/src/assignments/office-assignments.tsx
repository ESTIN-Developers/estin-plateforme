'use client';

import { useState } from 'react';
import { PageHeader } from '@estin/shell-ui';
import type { Application } from '../applications/types';
import { combine } from '../lib/combine';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import type { Subject } from '../subjects/types';
import { Loaded } from '../ui/page-states';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { AssignedStudents } from './assigned-students';
import type { Assignment } from './types';
import { UnassignedStudents } from './unassigned-students';

export function OfficeAssignments({ session }: { session: Session }) {
  const assignments = useApi<List<Assignment>>(apiPath('/assignments?includeCancelled=true'));
  const subjects = useApi<List<Subject>>(apiPath('/subjects'));
  const applications = useApi<List<Application>>(apiPath('/applications'));
  const data = combine({ assignments, subjects, applications });
  const [view, setView] = useState('assigned');
  const { notice, announce } = useNotice();
  return (
    <>
      <PageHeader
        title="Affectations"
        description="Les étudiants affectés cette année et ceux qui attendent encore un sujet."
      />
      {notice}
      <div className={styles.filters}>
        <Select
          label="Afficher"
          name="view"
          value={view}
          onChange={(event) => setView(event.target.value)}
          options={[
            { value: 'assigned', label: 'Étudiants affectés' },
            { value: 'unassigned', label: 'Étudiants sans affectation' },
          ]}
        />
      </div>
      <Loaded resource={data}>
        {({ assignments, subjects, applications }) =>
          view === 'assigned' ? (
            <AssignedStudents
              session={session}
              assignments={assignments.items}
              subjects={subjects.items}
              onDone={(message) => {
                announce(message);
                data.reload();
              }}
            />
          ) : (
            <UnassignedStudents assignments={assignments.items} applications={applications.items} />
          )
        }
      </Loaded>
    </>
  );
}
