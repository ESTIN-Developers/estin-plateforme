import { defineModule } from '@estin/shell-ui';
import { m } from './i18n';
import { labPage } from './page';
import { EditEquipmentPage, NewEquipmentPage } from './pages/equipment-form-page';
import { EquipmentListPage } from './pages/equipment-list-page';
import { EquipmentPage } from './pages/equipment-page';
import { HomePage } from './pages/home-page';
import { JournalPage } from './pages/journal-page';
import { LoansPage } from './pages/loans-page';
import { MembersPage } from './pages/members-page';
import { RequestPage } from './pages/request-page';
import { MyRequestsPage, NewRequestPage, RequestsToProcessPage } from './pages/requests-page';

/** Déclaration du module pour la coque. Un chemin fixe précède le chemin paramétré de même forme. */
export const materielModule = defineModule({
  id: 'materiel',
  label: m.moduleName,
  description: m.moduleDescription,
  pages: [
    labPage('', m.moduleName, 'home', HomePage),
    labPage('equipements', m.equipment.title, 'equipment', EquipmentListPage),
    labPage(
      'equipements/nouveau',
      m.equipment.newTitle,
      'equipment',
      NewEquipmentPage,
      'manageEquipment',
    ),
    labPage('equipements/:id', m.equipment.details, 'equipment', EquipmentPage),
    labPage(
      'equipements/:id/modifier',
      m.equipment.editTitle,
      'equipment',
      EditEquipmentPage,
      'manageEquipment',
    ),
    labPage('emprunts', m.loans.title, 'loans', LoansPage, 'borrowComponents'),
    labPage('demandes', m.requests.title, 'requests', MyRequestsPage, 'declareRequests'),
    labPage('demandes/nouvelle', m.requests.new, 'requests', NewRequestPage, 'declareRequests'),
    labPage(
      'demandes/a-traiter',
      m.requests.toProcess,
      'requests',
      RequestsToProcessPage,
      'decideRequests',
    ),
    labPage('demandes/:id', m.requests.details, 'requests', RequestPage, 'declareRequests'),
    labPage('membres', m.members.title, 'members', MembersPage, 'manageMembers'),
    labPage('journal', m.journal.title, 'journal', JournalPage, 'viewJournal'),
  ],
});
