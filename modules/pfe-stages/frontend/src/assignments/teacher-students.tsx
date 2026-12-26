'use client';

import { DataTable, PageHeader } from '@estin/shell-ui';
import { formatDate } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import type { Assignment } from './types';

function Students({ session, assignments }: { session: Session; assignments: Assignment[] }) {
  const name = useNames(
    session,
    assignments.map((assignment) => assignment.studentId),
  );
  return (
    <DataTable
      caption="Étudiants affectés"
      hideCaption
      rows={assignments}
      getRowKey={(assignment) => assignment.id}
      emptyMessage="Aucun étudiant affecté. Acceptez une candidature pour affecter un étudiant."
      columns={[
        { key: 'studentId', header: 'Étudiant', render: (a) => name(a.studentId) },
        {
          key: 'subjectTitle',
          header: 'Sujet',
          render: (a) => <a href={pagePath(`/sujets/${a.subjectId}`)}>{a.subjectTitle}</a>,
        },
        { key: 'createdAt', header: 'Affecté le', render: (a) => formatDate(a.createdAt) },
      ]}
    />
  );
}

export function TeacherStudents({ session }: { session: Session }) {
  const assignments = useApi<List<Assignment>>(apiPath('/assignments'));
  return (
    <>
      <PageHeader title="Affectations" description="Les étudiants que vous encadrez cette année." />
      <Loaded resource={assignments}>
        {({ items }) => <Students session={session} assignments={items} />}
      </Loaded>
    </>
  );
}
