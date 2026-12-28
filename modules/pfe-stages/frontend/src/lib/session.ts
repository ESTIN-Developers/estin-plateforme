export type Role = 'student' | 'teacher' | 'department-head' | 'administration';

/** Personne connectée, telle que la renvoie `GET /api/v1/identity/me`. */
export interface Session {
  personId: string;
  name: string;
  roles: Role[];
}

export const isAdmin = (session: Session) => session.roles.includes('administration');
/** Un chef de département est aussi enseignant. */
export const isTeacher = (session: Session) =>
  session.roles.includes('teacher') || session.roles.includes('department-head');
export const isStudent = (session: Session) => session.roles.includes('student');
