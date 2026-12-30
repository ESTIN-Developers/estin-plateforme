import { describe, expect, it } from 'vitest';
import { ALL_LAB_ROLES, permissionsOf } from './lab-roles.js';
import { refusalOf } from './lab-role.guard.js';

/** Matrice de la section 2 des Livrables Sprint 2, recopiée ligne à ligne. */
const MATRIX: Record<string, [string, ...string[]]> = {
  admin: [
    'viewEquipment',
    'manageEquipment',
    'viewEquipmentHistory',
    'viewComponents',
    'manageComponents',
    'borrowComponents',
    'reportAnomalies',
    'declareRequests',
    'decideRequests',
    'manageMaintenance',
    'manageMembers',
    'viewJournal',
  ],
  team_lead: [
    'viewEquipment',
    'manageEquipment',
    'viewEquipmentHistory',
    'viewComponents',
    'manageComponents',
    'borrowComponents',
    'reportAnomalies',
    'declareRequests',
    'decideRequests',
    'manageMaintenance',
  ],
  permanent: [
    'viewEquipment',
    'viewComponents',
    'borrowComponents',
    'reportAnomalies',
    'declareRequests',
  ],
  associate: ['viewEquipment', 'viewComponents', 'reportAnomalies', 'declareRequests'],
  guest: ['viewEquipment', 'viewComponents'],
};

describe('droits par rôle de laboratoire', () => {
  it.each(ALL_LAB_ROLES)('%s a exactement les droits de la matrice', (role) => {
    expect(permissionsOf(role)).toEqual(MATRIX[role]);
  });

  it('refuse une personne sans adhésion, inactive, ou une route sans droit déclaré', () => {
    expect(refusalOf(null, ['guest'])?.body.code).toBe('MATERIEL_NOT_A_MEMBER');
    expect(refusalOf({ role: 'admin', active: false }, ['admin'])?.body.code).toBe(
      'MATERIEL_MEMBERSHIP_INACTIVE',
    );
    expect(refusalOf({ role: 'guest', active: true }, ['admin'])?.body.code).toBe(
      'MATERIEL_ROLE_FORBIDDEN',
    );
    expect(refusalOf({ role: 'admin', active: true }, [])?.body.code).toBe(
      'MATERIEL_ROLE_FORBIDDEN',
    );
    expect(refusalOf({ role: 'guest', active: true }, ['guest'])).toBeUndefined();
  });
});
