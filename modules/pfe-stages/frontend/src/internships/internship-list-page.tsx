'use client';

import { isAdmin, isTeacher } from '../lib/session';
import { Screen } from '../ui/screen';
import { OfficeInternships } from './office-internships';
import { StudentInternships } from './student-internships';
import { TeacherInternships } from './teacher-internships';

export function InternshipListPage() {
  return (
    <Screen section="/stages">
      {(session) => {
        if (isAdmin(session)) return <OfficeInternships session={session} />;
        if (isTeacher(session)) return <TeacherInternships session={session} />;
        return <StudentInternships />;
      }}
    </Screen>
  );
}
