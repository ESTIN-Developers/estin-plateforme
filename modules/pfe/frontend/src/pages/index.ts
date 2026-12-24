import { ANY_ROLE, type ModulePage } from '../ui';
import { administrationPages } from './administration';
import { HomePage } from './home/home-page';
import { NotificationsPage } from './notifications/notifications-page';
import { studentPages } from './student';
import { teacherPages } from './teacher';

/** Pages du module, avec leurs rôles : accueil et avis pour tous, puis les pages de chaque espace. */
export const PFE_PAGES: ModulePage[] = [
  { path: '', title: "Projets de fin d'études", component: HomePage, roles: ANY_ROLE },
  { path: 'avis', title: 'Avis', component: NotificationsPage, roles: ANY_ROLE },
  ...studentPages,
  ...teacherPages,
  ...administrationPages,
];
