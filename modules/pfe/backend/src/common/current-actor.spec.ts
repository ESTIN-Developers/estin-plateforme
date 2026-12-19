import type { AuthenticatedUser } from '@estin/identity-auth';
import { describe, expect, it } from 'vitest';
import { isAdministration, isStudent, isTeacher, toActor, type Actor } from './current-actor.js';
import { PFE_ERRORS } from './pfe-errors.js';

const user = (overrides: Partial<AuthenticatedUser>): AuthenticatedUser => ({
  personId: 'ens-0001',
  roles: [],
  departmentId: null,
  username: 'ens-0001',
  name: 'Nom affiché',
  email: 'ens-0001@estin.test',
  ...overrides,
});

const actor = (roles: Actor['roles']): Actor => ({ personId: 'x', roles, departmentId: null });

describe('acteur courant', () => {
  it("toActor ne garde que l'identifiant, les rôles et le département (jamais le nom ni le courriel)", () => {
    expect(
      toActor(user({ personId: 'ens-0009', roles: ['teacher'], departmentId: 'dep-ia' })),
    ).toEqual({ personId: 'ens-0009', roles: ['teacher'], departmentId: 'dep-ia' });
  });

  it('isTeacher : enseignant ou chef de département', () => {
    expect(isTeacher(actor(['teacher']))).toBe(true);
    expect(isTeacher(actor(['department-head']))).toBe(true);
    expect(isTeacher(actor(['student']))).toBe(false);
    expect(isTeacher(actor(['administration']))).toBe(false);
  });

  it('isStudent et isAdministration', () => {
    expect(isStudent(actor(['student']))).toBe(true);
    expect(isStudent(actor(['teacher']))).toBe(false);
    expect(isAdministration(actor(['administration']))).toBe(true);
    expect(isAdministration(actor([]))).toBe(false);
  });
});

describe('codes d’erreur du module', () => {
  it('préfixés PFE_ (moduleErrorCode)', () => {
    expect(PFE_ERRORS).toEqual({
      CAMPAIGN_CLOSED: 'PFE_CAMPAIGN_CLOSED',
      SUBJECT_NOT_EDITABLE: 'PFE_SUBJECT_NOT_EDITABLE',
      SUBJECT_LIMIT_REACHED: 'PFE_SUBJECT_LIMIT_REACHED',
      APPLICATION_LIMIT_REACHED: 'PFE_APPLICATION_LIMIT_REACHED',
      ALREADY_ASSIGNED: 'PFE_ALREADY_ASSIGNED',
      SCHEDULE_CONFLICT: 'PFE_SCHEDULE_CONFLICT',
      DOCUMENT_TYPE_INVALID: 'PFE_DOCUMENT_TYPE_INVALID',
      NOT_IN_SCOPE: 'PFE_NOT_IN_SCOPE',
    });
  });
});
