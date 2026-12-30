import { defineModule } from '@estin/shell-ui';
import { ApplicationsPage } from './applications/applications-page';
import { AssignmentsPage } from './assignments/assignments-page';
import { DefenseDetailPage } from './defenses/defense-detail-page';
import { DefensesPage } from './defenses/defenses-page';
import { PlanningPage } from './defenses/planning-page';
import { ScheduleDefensePage } from './defenses/schedule-defense-page';
import { AuthorizationsPage } from './dossiers/authorizations-page';
import { DossierDetailPage } from './dossiers/dossier-detail-page';
import { DossiersPage } from './dossiers/dossiers-page';
import { StudentSummaryPage } from './follow-up/student-summary-page';
import { HelpPage } from './pages/help-page';
import { HomePage } from './pages/home-page';
import { EditSubjectPage } from './subjects/edit-subject-page';
import { NewSubjectPage } from './subjects/new-subject-page';
import { SubjectDetailPage } from './subjects/subject-detail-page';
import { SubjectListPage } from './subjects/subject-list-page';

/** Déclaration du module pour la coque : menu et pages sous /pfe-iris. */
export const pfeIrisModule = defineModule({
  id: 'pfe-iris',
  label: 'PFE IRIS',
  description:
    'Gestion des projets de fin d’études (sujets, candidatures, dossiers et soutenances).',
  pages: [
    { path: '', title: 'PFE IRIS', component: HomePage },
    { path: 'sujets', title: 'Sujets — PFE IRIS', component: SubjectListPage },
    { path: 'sujets/nouveau', title: 'Proposer un sujet — PFE IRIS', component: NewSubjectPage },
    {
      path: 'sujets/:id/modifier',
      title: 'Modifier un sujet — PFE IRIS',
      component: EditSubjectPage,
    },
    { path: 'sujets/:id', title: 'Détail du sujet — PFE IRIS', component: SubjectDetailPage },
    { path: 'candidatures', title: 'Candidatures — PFE IRIS', component: ApplicationsPage },
    { path: 'affectations', title: 'Affectations — PFE IRIS', component: AssignmentsPage },
    { path: 'dossiers', title: 'Dossiers PFE — PFE IRIS', component: DossiersPage },
    { path: 'dossiers/:id', title: 'Dossier PFE — PFE IRIS', component: DossierDetailPage },
    {
      path: 'autorisations',
      title: 'Autorisations de soutenance — PFE IRIS',
      component: AuthorizationsPage,
    },
    { path: 'planification', title: 'Planification — PFE IRIS', component: PlanningPage },
    { path: 'soutenances', title: 'Soutenances — PFE IRIS', component: DefensesPage },
    {
      path: 'soutenances/programmer/:id',
      title: 'Programmer une soutenance — PFE IRIS',
      component: ScheduleDefensePage,
    },
    {
      path: 'soutenances/:id',
      title: 'Détail de soutenance — PFE IRIS',
      component: DefenseDetailPage,
    },
    {
      path: 'etudiants/:id',
      title: 'Suivi étudiant — PFE IRIS',
      component: StudentSummaryPage,
    },
    { path: 'aide', title: 'Aide — PFE IRIS', component: HelpPage },
  ],
});
