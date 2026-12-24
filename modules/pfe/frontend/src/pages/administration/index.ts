import type { ModulePage } from '../../ui';
import { AdminActivityLogPage } from './activity-log-page';
import { AdminAssignmentsPage } from './assignments-page';
import { AdminDefensePage } from './defense-page';
import { AdminDefensesPage } from './defenses-page';
import { AdminProjectsPage } from './projects-page';
import { AdminSchedulePage } from './schedule-page';
import { AdminSettingsPage } from './settings-page';
import { AdminSubjectPage } from './subject-page';
import { AdminSubjectsPage } from './subjects-page';

/** Pages de la scolarité, sous `/pfe/administration/…`, réservées au rôle `administration` (N-1). */
const pages: Omit<ModulePage, 'roles'>[] = [
  { path: 'administration/sujets', title: 'Sujets proposés', component: AdminSubjectsPage },
  { path: 'administration/sujets/:ref', title: 'Examen du sujet', component: AdminSubjectPage },
  {
    path: 'administration/affectations',
    title: 'État des affectations',
    component: AdminAssignmentsPage,
  },
  { path: 'administration/dossiers', title: 'Suivi des dossiers', component: AdminProjectsPage },
  {
    path: 'administration/soutenances',
    title: 'Soutenances par jour',
    component: AdminDefensesPage,
  },
  { path: 'administration/soutenances/:ref', title: 'Soutenance', component: AdminDefensePage },
  {
    path: 'administration/soutenances/programmer/:id',
    title: 'Programmer une soutenance',
    component: AdminSchedulePage,
  },
  {
    path: 'administration/journal',
    title: 'Journal des opérations',
    component: AdminActivityLogPage,
  },
  {
    path: 'administration/parametres',
    title: 'Paramètres de la campagne',
    component: AdminSettingsPage,
  },
];

const ADMINISTRATION_ROLES = ['administration'] as const;

export const administrationPages: ModulePage[] = pages.map((page) => ({
  ...page,
  roles: ADMINISTRATION_ROLES,
}));
