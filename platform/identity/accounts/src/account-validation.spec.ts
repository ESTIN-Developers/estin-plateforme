import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import {
  validateCreateAccount,
  validateListQuery,
  validatePersonIdParam,
  validateRoleAssignmentBody,
  validateUpdateAccount,
} from './account-validation.js';
import { generateTemporaryPassword } from './temporary-password.js';

function fieldsOf(fn: () => unknown): { path: string; rule: string }[] {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    const body = (error as ApiException).body;
    expect(body.code).toBe('VALIDATION_FAILED');
    return (body.detail as { fields: { path: string; rule: string }[] }).fields.map(
      ({ path, rule }) => ({ path, rule }),
    );
  }
  throw new Error('Une erreur de validation était attendue.');
}

const valid = {
  personId: 'etu-0107',
  firstName: ' Lyna ',
  lastName: 'Aït  Ahmed',
  email: 'Etu-0107@ESTIN.dz',
  role: 'student',
};

describe('validateCreateAccount', () => {
  it('normalise une demande valide', () => {
    expect(validateCreateAccount({ ...valid, departmentId: 'dep-0002' })).toEqual({
      personId: 'etu-0107',
      firstName: 'Lyna',
      lastName: 'Aït Ahmed',
      email: 'etu-0107@estin.dz',
      role: 'student',
      departmentId: 'dep-0002',
    });
  });

  it('refuse une adresse hors @estin.dz', () => {
    expect(fieldsOf(() => validateCreateAccount({ ...valid, email: 'lyna@gmail.com' }))).toEqual([
      { path: 'email', rule: 'FORMAT' },
    ]);
  });

  it('liste tous les champs fautifs à la fois', () => {
    expect(fieldsOf(() => validateCreateAccount({ email: 'x' }))).toEqual([
      { path: 'personId', rule: 'REQUIRED' },
      { path: 'firstName', rule: 'REQUIRED' },
      { path: 'lastName', rule: 'REQUIRED' },
      { path: 'email', rule: 'FORMAT' },
      { path: 'role', rule: 'REQUIRED' },
    ]);
  });

  it.each([
    [{ personId: 'tst-0009' }, 'personId'],
    [{ personId: 'ETU-1' }, 'personId'],
    [{ role: 'department-head' }, 'role'],
    [{ role: 'admin' }, 'role'],
    [{ firstName: '<script>' }, 'firstName'],
    [{ lastName: 'x'.repeat(101) }, 'lastName'],
    [{ departmentId: 'IA' }, 'departmentId'],
    [{ enabled: false }, 'enabled'],
    [{ password: 'secret' }, 'password'],
  ])('refuse %o', (override, path) => {
    expect(
      fieldsOf(() => validateCreateAccount({ ...valid, ...override })).map((f) => f.path),
    ).toEqual([path]);
  });

  it('refuse un corps qui n’est pas un objet', () => {
    expect(fieldsOf(() => validateCreateAccount([]))).toEqual([{ path: 'body', rule: 'TYPE' }]);
  });
});

describe('validateUpdateAccount', () => {
  it('accepte une modification partielle', () => {
    expect(validateUpdateAccount({ role: 'teacher', enabled: false })).toEqual({
      role: 'teacher',
      enabled: false,
    });
  });

  it('exige au moins un champ et refuse de changer l’identifiant', () => {
    expect(fieldsOf(() => validateUpdateAccount({}))).toEqual([{ path: 'body', rule: 'REQUIRED' }]);
    expect(fieldsOf(() => validateUpdateAccount({ personId: 'etu-0001' }))).toEqual([
      { path: 'personId', rule: 'NOT_ALLOWED' },
    ]);
  });

  it('garde la règle @estin.dz sur un changement d’adresse', () => {
    expect(fieldsOf(() => validateUpdateAccount({ email: 'a@estin.test' }))).toEqual([
      { path: 'email', rule: 'FORMAT' },
    ]);
    expect(fieldsOf(() => validateUpdateAccount({ enabled: 'non' }))).toEqual([
      { path: 'enabled', rule: 'TYPE' },
    ]);
  });
});

describe('validateListQuery', () => {
  it('a des valeurs par défaut', () => {
    expect(validateListQuery({})).toEqual({ q: '', page: 1, pageSize: 20 });
  });

  it('refuse une pagination invalide', () => {
    expect(fieldsOf(() => validateListQuery({ page: '0', pageSize: '500' }))).toEqual([
      { path: 'query.page', rule: 'FORMAT' },
      { path: 'query.pageSize', rule: 'FORMAT' },
    ]);
  });

  it('refuse un identifiant de chemin invalide par un 404', () => {
    expect(() => validatePersonIdParam('../admin')).toThrow(ApiException);
    expect(validatePersonIdParam('etu-0083')).toBe('etu-0083');
  });
});

describe('validateRoleAssignmentBody', () => {
  it('normalise, déduplique et met dans l’ordre canonique', () => {
    expect(
      validateRoleAssignmentBody({ roles: ['department-head', 'teacher', 'teacher'] }),
    ).toEqual(['teacher', 'department-head']);
    expect(validateRoleAssignmentBody({ roles: [] })).toEqual([]);
  });

  it.each([
    [{}, 'roles', 'REQUIRED'],
    [{ roles: 'teacher' }, 'roles', 'TYPE'],
    [{ roles: ['teacher', 1] }, 'roles', 'TYPE'],
    [{ roles: ['admin'] }, 'roles', 'FORMAT'],
    [{ roles: [' TEACHER '] }, 'roles', 'FORMAT'],
    [{ roles: [], personId: 'etu-0001' }, 'personId', 'NOT_ALLOWED'],
  ])('refuse %o', (body, path, rule) => {
    expect(fieldsOf(() => validateRoleAssignmentBody(body))).toEqual([{ path, rule }]);
  });

  it('refuse un corps non objet', () => {
    expect(fieldsOf(() => validateRoleAssignmentBody([]))).toEqual([
      { path: 'body', rule: 'TYPE' },
    ]);
  });
});

describe('generateTemporaryPassword', () => {
  it('produit 16 caractères variés, différents à chaque appel', () => {
    const passwords = new Set(Array.from({ length: 50 }, () => generateTemporaryPassword()));
    expect(passwords.size).toBe(50);
    for (const password of passwords) {
      expect(password).toHaveLength(16);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[2-9]/);
      expect(password).toMatch(/[-_.!?]/);
      expect(password).not.toMatch(/[0O1lI]/);
    }
  });
});
