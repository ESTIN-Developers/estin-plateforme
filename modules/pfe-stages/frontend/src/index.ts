import { defineModule } from '@estin/shell-ui';
import { ApplicationsPage } from './applications/applications-page';
import { ArchivesPage } from './archives/archives-page';
import { AssignmentsPage } from './assignments/assignments-page';
import { JournalPage } from './audit/journal-page';
import { DefenseListPage } from './defenses/defense-list-page';
import { DefensePage } from './defenses/defense-page';
import { ProposalPage } from './defenses/proposal-page';
import { SchedulePage } from './defenses/schedule-page';
import { FileListPage } from './files/file-list-page';
import { FilePage } from './files/file-page';
import { IndicatorsPage } from './follow-up/indicators-page';
import { SubjectWatchPage } from './follow-up/subject-watch-page';
import { SummaryPage } from './follow-up/summary-page';
import { AgreementPage } from './internships/agreement-page';
import { EditInternshipPage } from './internships/edit-internship-page';
import { InternshipListPage } from './internships/internship-list-page';
import { InternshipPage } from './internships/internship-page';
import { NewInternshipPage } from './internships/new-internship-page';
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
    { path: 'dossiers', title: 'Dossiers de PFE', component: FileListPage },
    { path: 'dossiers/:id', title: 'Dossier de PFE', component: FilePage },
    { path: 'soutenances', title: 'Soutenances', component: DefenseListPage },
    { path: 'soutenances/proposition', title: 'Proposition de planning', component: ProposalPage },
    {
      path: 'soutenances/programmer/:id',
      title: 'Programmer la soutenance',
      component: SchedulePage,
    },
    { path: 'soutenances/:id', title: 'Soutenance de PFE', component: DefensePage },
    { path: 'suivi', title: 'Suivi', component: IndicatorsPage },
    { path: 'suivi/sujets', title: 'Sujets à surveiller', component: SubjectWatchPage },
    { path: 'suivi/affectations', title: 'Récapitulatif des affectations', component: SummaryPage },
    { path: 'journal', title: 'Journal', component: JournalPage },
    { path: 'archives', title: 'Archives', component: ArchivesPage },
    { path: 'stages', title: 'Stages', component: InternshipListPage },
    { path: 'stages/nouveau', title: 'Déclarer mon stage', component: NewInternshipPage },
    { path: 'stages/:id', title: 'Déclaration de stage', component: InternshipPage },
    {
      path: 'stages/:id/modifier',
      title: 'Corriger la déclaration',
      component: EditInternshipPage,
    },
    { path: 'stages/:id/convention', title: 'Convention de stage', component: AgreementPage },
    { path: 'avis', title: 'Avis', component: NotificationsPage },
  ],
});
