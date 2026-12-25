'use client';

import { isAdmin, isTeacher } from '../lib/session';
import { Screen } from '../ui/screen';
import { OfficeApplications } from './office-applications';
import { StudentApplications } from './student-applications';
import { TeacherApplications } from './teacher-applications';

export function ApplicationsPage() {
  return (
    <Screen section="/candidatures">
      {(session) => {
        if (isAdmin(session)) return <OfficeApplications session={session} />;
        if (isTeacher(session)) return <TeacherApplications session={session} />;
        return <StudentApplications session={session} />;
      }}
    </Screen>
  );
}
