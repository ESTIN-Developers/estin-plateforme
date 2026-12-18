import { ANY_ROLE, defineModule, type ModulePage } from './ui';
import { administrationPages } from './pages/administration';
import { HomePage } from './pages/home/home-page';
import { NotificationsPage } from './pages/notifications/notifications-page';
import { studentPages } from './pages/student';
import { teacherPages } from './pages/teacher';

// Pour le menu de l'application web : chemins des pages et clés des compteurs par rôle.
export { PATHS } from './paths';
export { COMMON_LINKS, ROLE_LINKS, counterLabel, type RoleLink } from './pages/home/role-links';

/** Pages communes à tous les rôles : accueil (liens selon le rôle) et avis. */
const commonPages: ModulePage[] = [
  { path: '', title: "Projets de fin d'études", component: HomePage, roles: ANY_ROLE },
  { path: 'avis', title: 'Avis', component: NotificationsPage, roles: ANY_ROLE },
];

/** Déclaration du module pour la coque : menu et pages sous /pfe, par rôle. */
export const pfeModule = defineModule({
  id: 'pfe',
  label: 'PFE',
  description: "Projets de fin d'études\u00a0: sujets, candidatures, dossiers et soutenances.",
  pages: [...commonPages, ...studentPages, ...teacherPages, ...administrationPages],
});
