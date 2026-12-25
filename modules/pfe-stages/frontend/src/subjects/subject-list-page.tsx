'use client';

import { isAdmin, isTeacher } from '../lib/session';
import { Screen } from '../ui/screen';
import { Catalogue } from './catalogue';
import { OfficeSubjects } from './office-subjects';
import { TeacherSubjects } from './teacher-subjects';

export function SubjectListPage() {
  return (
    <Screen section="/sujets">
      {(session) => {
        if (isAdmin(session)) return <OfficeSubjects session={session} />;
        if (isTeacher(session)) return <TeacherSubjects />;
        return <Catalogue session={session} />;
      }}
    </Screen>
  );
}
