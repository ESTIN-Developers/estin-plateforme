import type { LabRole } from '../generated/prisma/enums.js';

export type { LabRole };

export const ALL_LAB_ROLES = [
  'admin',
  'team_lead',
  'permanent',
  'associate',
  'guest',
] as const satisfies readonly LabRole[];

/** Matrice des droits de la section 2 des Livrables Sprint 2, une ligne par action. */
export const PERMISSIONS = {
  viewEquipment: ALL_LAB_ROLES,
  manageEquipment: ['admin', 'team_lead'],
  viewEquipmentHistory: ['admin', 'team_lead'],
  viewComponents: ALL_LAB_ROLES,
  manageComponents: ['admin', 'team_lead'],
  borrowComponents: ['admin', 'team_lead', 'permanent'],
  reportAnomalies: ['admin', 'team_lead', 'permanent', 'associate'],
  declareRequests: ['admin', 'team_lead', 'permanent', 'associate'],
  decideRequests: ['admin', 'team_lead'],
  manageMaintenance: ['admin', 'team_lead'],
  manageMembers: ['admin'],
  viewJournal: ['admin'],
} as const satisfies Record<string, readonly LabRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export const can = (role: LabRole, permission: Permission): boolean =>
  (PERMISSIONS[permission] as readonly LabRole[]).includes(role);

export const permissionsOf = (role: LabRole): Permission[] =>
  (Object.keys(PERMISSIONS) as Permission[]).filter((permission) => can(role, permission));

/** Rôles prévenus des alertes, anomalies, demandes et échéances. */
export const LEAD_ROLES: LabRole[] = ['admin', 'team_lead'];
export const isLead = (role: LabRole): boolean => LEAD_ROLES.includes(role);
