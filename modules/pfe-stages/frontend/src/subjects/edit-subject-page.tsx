'use client';

import { Alert, PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import { isTeacher, type Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { isAuthor, isEditable } from './rules';
import { SubjectForm } from './subject-form';
import type { Subject } from './types';

function EditSubject({ session, id }: { session: Session; id: string }) {
  const subject = useApi<Subject>(apiPath(`/subjects/${encodeURIComponent(id)}`));
  return (
    <>
      <PageHeader title="Modifier le sujet" />
      <Loaded resource={subject}>
        {(data) =>
          isAuthor(session, data) && isEditable(data.status) ? (
            <SubjectForm subject={data} />
          ) : (
            <Alert tone="warning">
              <p>
                Seul son auteur modifie un sujet, tant qu’il est en brouillon ou renvoyé par la
                scolarité.
              </p>
              <a href={pagePath(`/sujets/${data.id}`)}>Voir le sujet</a>
            </Alert>
          )
        }
      </Loaded>
    </>
  );
}

export function EditSubjectPage({ params }: ModulePageProps) {
  return (
    <Screen section="/sujets" allow={isTeacher}>
      {(session) => <EditSubject session={session} id={params['id'] ?? ''} />}
    </Screen>
  );
}
