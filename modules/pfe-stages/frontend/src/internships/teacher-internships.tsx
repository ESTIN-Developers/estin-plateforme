'use client';

import { DataTable, PageHeader } from '@estin/shell-ui';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { organizationColumn, periodColumn, statusColumn, studentColumn } from './columns';
import type { Internship } from './types';

function Supervised({ session, internships }: { session: Session; internships: Internship[] }) {
  const name = useNames(
    session,
    internships.map((internship) => internship.studentId),
  );
  return (
    <DataTable
      caption="Stages des PFE que vous encadrez"
      hideCaption
      rows={internships}
      getRowKey={(internship) => internship.id}
      emptyMessage="Aucune déclaration : les stages des étudiants que vous encadrez apparaîtront ici."
      columns={[
        studentColumn(name),
        { key: 'subjectTitle', header: 'Sujet' },
        organizationColumn,
        periodColumn,
        statusColumn,
      ]}
    />
  );
}

export function TeacherInternships({ session }: { session: Session }) {
  const internships = useApi<List<Internship>>(apiPath('/internships'));
  return (
    <>
      <PageHeader
        title="Stages de mes étudiants"
        description="Les organismes d’accueil des étudiants dont vous encadrez le PFE, en lecture seule."
      />
      <Loaded resource={internships}>
        {({ items }) => <Supervised session={session} internships={items} />}
      </Loaded>
    </>
  );
}
