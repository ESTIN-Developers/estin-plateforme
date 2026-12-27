'use client';

import { PageHeader } from '@estin/shell-ui';
import { isTeacher } from '../lib/session';
import { Screen } from '../ui/screen';
import { SubjectForm } from './subject-form';

export function NewSubjectPage() {
  return (
    <Screen section="/sujets" allow={isTeacher}>
      {() => (
        <>
          <PageHeader
            title="Nouveau sujet"
            description="Le sujet est enregistré en brouillon : rien n’est envoyé avant que vous le soumettiez."
          />
          <SubjectForm />
        </>
      )}
    </Screen>
  );
}
