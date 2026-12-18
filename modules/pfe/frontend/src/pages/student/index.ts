import type { ModulePage } from '../../ui';
import { StudentApplicationsPage } from './applications-page';
import { StudentProjectPage } from './project-page';
import { StudentSubjectPage } from './subject-page';
import { StudentSubjectsPage } from './subjects-page';

/** Pages de l'étudiant, sous `/pfe/etudiant/…`, réservées au rôle `student` (N-1). */
const pages: Omit<ModulePage, 'roles'>[] = [
  { path: 'etudiant/sujets', title: 'Sujets de PFE', component: StudentSubjectsPage },
  { path: 'etudiant/sujets/:ref', title: 'Sujet de PFE', component: StudentSubjectPage },
  { path: 'etudiant/candidatures', title: 'Mes candidatures', component: StudentApplicationsPage },
  { path: 'etudiant/pfe', title: 'Mon PFE', component: StudentProjectPage },
];

const STUDENT_ROLES = ['student'] as const;

export const studentPages: ModulePage[] = pages.map((page) => ({ ...page, roles: STUDENT_ROLES }));
