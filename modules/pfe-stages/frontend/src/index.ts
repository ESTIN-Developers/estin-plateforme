import { defineModule } from '@estin/shell-ui';
import { ApplicationsPage } from './applications/applications-page';
import { AssignmentsPage } from './assignments/assignments-page';
import { NotificationsPage } from './notifications/notifications-page';
import { HomePage } from './pages/home-page';
import { EditSubjectPage } from './subjects/edit-subject-page';
import { NewSubjectPage } from './subjects/new-subject-page';
import { SubjectListPage } from './subjects/subject-list-page';
import { SubjectPage } from './subjects/subject-page';

/** Déclaration du module pour la coque : menu et pages sous /pfe-stages. */
export const pfeStagesModule = defineModule({
  id: 'pfe-stages',
  label: 'PFE et stages',
  description: 'Projets de fin d’études et stages, des sujets à l’archivage.',
  pages: [
    { path: '', title: 'PFE et stages', component: HomePage },
    { path: 'sujets', title: 'Sujets de PFE', component: SubjectListPage },
    // La première correspondance l'emporte : `nouveau` avant `:id`.
    { path: 'sujets/nouveau', title: 'Nouveau sujet', component: NewSubjectPage },
    { path: 'sujets/:id', title: 'Sujet de PFE', component: SubjectPage },
    { path: 'sujets/:id/modifier', title: 'Modifier le sujet', component: EditSubjectPage },
    { path: 'candidatures', title: 'Candidatures', component: ApplicationsPage },
    { path: 'affectations', title: 'Affectations', component: AssignmentsPage },
    { path: 'avis', title: 'Avis', component: NotificationsPage },
  ],
});
