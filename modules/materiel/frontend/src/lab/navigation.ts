import type { m } from '../i18n';
import { paths } from '../paths';
import type { Permission } from '../types';

export type NavKey = Exclude<keyof (typeof m)['nav'], 'label' | 'menu'>;

/** Entrées du menu des maquettes ; « Membres » et « Journal » sont réservés à l'administrateur. */
export const NAVIGATION: { key: NavKey; href: string; permission?: Permission }[] = [
  { key: 'home', href: paths.home },
  { key: 'equipment', href: paths.equipment },
  { key: 'components', href: paths.components },
  { key: 'loans', href: paths.loans, permission: 'borrowComponents' },
  { key: 'maintenance', href: paths.maintenance, permission: 'reportAnomalies' },
  { key: 'requests', href: paths.requests, permission: 'declareRequests' },
  { key: 'members', href: paths.members, permission: 'manageMembers' },
  { key: 'journal', href: paths.journal, permission: 'viewJournal' },
];
