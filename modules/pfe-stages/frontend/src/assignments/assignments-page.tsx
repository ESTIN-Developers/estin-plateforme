'use client';

import { isAdmin, isTeacher, type Session } from '../lib/session';
import { Screen } from '../ui/screen';
import { OfficeAssignments } from './office-assignments';
import { TeacherStudents } from './teacher-students';

const followsStudents = (session: Session) => isAdmin(session) || isTeacher(session);

export function AssignmentsPage() {
  return (
    <Screen section="/affectations" allow={followsStudents}>
      {(session) =>
        isAdmin(session) ? (
          <OfficeAssignments session={session} />
        ) : (
          <TeacherStudents session={session} />
        )
      }
    </Screen>
  );
}
