import type { ModulePage } from '../../ui';
import { TeacherApplicationsPage } from './applications-page';
import { TeacherDefensePage } from './defense-page';
import { TeacherJuriesPage } from './juries-page';
import { TeacherNewSubjectPage } from './new-subject-page';
import { TeacherSubjectPage } from './subject-page';
import { TeacherSubjectsPage } from './subjects-page';
import { TeacherSupervisedPage } from './supervised-page';
import { TeacherSupervisedProjectPage } from './supervised-project-page';

/**
 * Pages de l'enseignant et du chef de département (mêmes opérations dans le contrat), sous
 * `/pfe/enseignant/…`. `sujets/nouveau` précède `sujets/:ref` : la coque prend la première page
 * dont le chemin correspond. Chemins recopiés dans `MODULE_PAGE_PATHS` du backend (liens des avis).
 * Réservées aux rôles `teacher` et `department-head` (N-1).
 */
const pages: Omit<ModulePage, 'roles'>[] = [
  { path: 'enseignant/sujets', title: 'Mes sujets', component: TeacherSubjectsPage },
  {
    path: 'enseignant/sujets/nouveau',
    title: 'Proposer un sujet',
    component: TeacherNewSubjectPage,
  },
  { path: 'enseignant/sujets/:ref', title: 'Mon sujet', component: TeacherSubjectPage },
  {
    path: 'enseignant/candidatures',
    title: 'Candidatures reçues',
    component: TeacherApplicationsPage,
  },
  { path: 'enseignant/encadres', title: 'Étudiants encadrés', component: TeacherSupervisedPage },
  {
    path: 'enseignant/encadres/:id',
    title: 'Dossier encadré',
    component: TeacherSupervisedProjectPage,
  },
  { path: 'enseignant/jurys', title: 'Mes jurys', component: TeacherJuriesPage },
  { path: 'enseignant/jurys/:ref', title: 'Soutenance', component: TeacherDefensePage },
];

const TEACHER_ROLES = ['teacher', 'department-head'] as const;

export const teacherPages: ModulePage[] = pages.map((page) => ({ ...page, roles: TEACHER_ROLES }));
