import type { LitanModulePage } from './space/with-space';
import { HomePage } from './pages/home-page';
import { CataloguePage } from './pages/catalogue-page';
import { NewEquipmentPage } from './pages/new-equipment-page';
import { EquipmentDetailPage } from './pages/equipment-detail-page';
import { ComponentsPage } from './pages/components-page';
import { LoansPage } from './pages/loans-page';
import { MaintenancePage } from './pages/maintenance-page';
import { RequestsPage } from './pages/requests-page';
import { ReferentialsPage } from './pages/referentials-page';
import { MembersPage } from './pages/members-page';
import { AuditPage } from './pages/audit-page';

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

export const LITAN_PAGES: readonly LitanModulePage[] = [
  { path: '', title: 'Matériel LITAN', roles: ALL_ROLES, component: HomePage },
  { path: 'catalogue', title: 'Catalogue du matériel', roles: ALL_ROLES, component: CataloguePage },
  {
    path: 'materiel/nouveau',
    title: 'Enregistrer un matériel',
    roles: ['administration'],
    component: NewEquipmentPage,
  },
  {
    path: 'materiel/:id',
    title: 'Fiche matériel',
    roles: ALL_ROLES,
    component: EquipmentDetailPage,
  },
  {
    path: 'composants',
    title: 'Stock des composants',
    roles: ALL_ROLES,
    component: ComponentsPage,
  },
  { path: 'emprunts', title: 'Emprunts de matériel', roles: ALL_ROLES, component: LoansPage },
  {
    path: 'maintenance',
    title: 'Maintenance et interventions',
    roles: ALL_ROLES,
    component: MaintenancePage,
  },
  { path: 'demandes', title: 'Demandes internes', roles: ALL_ROLES, component: RequestsPage },
  {
    path: 'referentiels',
    title: 'Référentiels LITAN',
    roles: ['administration'],
    component: ReferentialsPage,
  },
  {
    path: 'membres',
    title: 'Membres et équipes du laboratoire',
    roles: ['administration'],
    component: MembersPage,
  },
  {
    path: 'journal',
    title: "Journal d'audit LITAN",
    roles: ['administration'],
    component: AuditPage,
  },
];
