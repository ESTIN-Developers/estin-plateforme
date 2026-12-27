'use client';

import { Alert, PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import { isStudent, type Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { InternshipForm } from './internship-form';
import type { Internship } from './types';

function EditInternship({ session, id }: { session: Session; id: string }) {
  const internship = useApi<Internship>(apiPath(`/internships/${encodeURIComponent(id)}`));
  return (
    <Loaded resource={internship}>
      {(data) =>
        data.studentId === session.personId && data.status === 'submitted' ? (
          <InternshipForm internship={data} />
        ) : (
          <Alert tone="warning">
            <p>Seul son auteur corrige une déclaration, tant qu’elle est en attente.</p>
            <a href={pagePath(`/stages/${data.id}`)}>Voir la déclaration</a>
          </Alert>
        )
      }
    </Loaded>
  );
}

export function EditInternshipPage({ params }: ModulePageProps) {
  return (
    <Screen section="/stages" allow={isStudent}>
      {(session) => (
        <>
          <PageHeader title="Corriger la déclaration" />
          <EditInternship session={session} id={params['id'] ?? ''} />
        </>
      )}
    </Screen>
  );
}
