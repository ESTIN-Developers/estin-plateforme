import {
  checkEstinEmail,
  EMAIL_CHECK_MESSAGES,
  PLATFORM_ROLES,
  canonicalRoles,
  isPlatformRole,
  type PlatformRole,
} from '@estin/identity-core';
import { ErrorCode, type FieldError } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import {
  ACCOUNT_PERSON_ID_PATTERN,
  ASSIGNABLE_ROLES,
  isAssignableRole,
  type AssignableRole,
} from './account.js';

export interface CreateAccountInput {
  personId: string;
  firstName: string;
  lastName: string;
  email: string;
  role: AssignableRole;
  departmentId: string | null;
}

export interface UpdateAccountInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  role?: AssignableRole;
  enabled?: boolean;
}

export interface ListAccountsQuery {
  q: string;
  page: number;
  pageSize: number;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
const NAME_MAX_LENGTH = 100;
const DEPARTMENT_ID_PATTERN = /^dep-[a-z0-9]+$/;
// Lettres (accents compris), espaces, apostrophes, traits d'union, points.
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} '’.-]*$/u;

export class FieldErrors {
  readonly list: FieldError[] = [];

  add(path: string, rule: string, message: string): void {
    this.list.push({ path, rule, message });
  }

  throwIfAny(): void {
    if (this.list.length > 0) {
      throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, { fields: this.list });
    }
  }
}

function asObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, {
      fields: [{ path: 'body', rule: 'TYPE', message: 'Le corps doit être un objet JSON.' }],
    });
  }
  return body as Record<string, unknown>;
}

export function rejectUnknown(
  body: Record<string, unknown>,
  allowed: readonly string[],
  errors: FieldErrors,
): void {
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) {
      errors.add(key, 'NOT_ALLOWED', 'Ce champ ne peut pas être fourni ici.');
    }
  }
}

function name(
  value: unknown,
  path: string,
  label: string,
  errors: FieldErrors,
): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.add(path, 'REQUIRED', `${label} est obligatoire.`);
    return undefined;
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length > NAME_MAX_LENGTH) {
    errors.add(path, 'MAX_LENGTH', `${label} ne doit pas dépasser ${NAME_MAX_LENGTH} caractères.`);
    return undefined;
  }
  if (!NAME_PATTERN.test(trimmed)) {
    errors.add(path, 'FORMAT', `${label} contient des caractères non autorisés.`);
    return undefined;
  }
  return trimmed;
}

function email(value: unknown, errors: FieldErrors): string | undefined {
  const check = checkEstinEmail(value);
  if (!check.ok) {
    errors.add(
      'email',
      check.reason === 'empty' ? 'REQUIRED' : 'FORMAT',
      EMAIL_CHECK_MESSAGES[check.reason],
    );
    return undefined;
  }
  return check.email;
}

function role(value: unknown, errors: FieldErrors): AssignableRole | undefined {
  if (!isAssignableRole(value)) {
    errors.add(
      'role',
      value === undefined ? 'REQUIRED' : 'FORMAT',
      `Rôle attendu : ${ASSIGNABLE_ROLES.join(', ')}.`,
    );
    return undefined;
  }
  return value;
}

/** Corps de `POST /identity/accounts`. */
export function validateCreateAccount(body: unknown): CreateAccountInput {
  const input = asObject(body);
  const errors = new FieldErrors();
  rejectUnknown(
    input,
    ['personId', 'firstName', 'lastName', 'email', 'role', 'departmentId'],
    errors,
  );

  const personId = typeof input['personId'] === 'string' ? input['personId'].trim() : undefined;
  if (!personId) {
    errors.add('personId', 'REQUIRED', "L'identifiant ESTIN est obligatoire.");
  } else if (!ACCOUNT_PERSON_ID_PATTERN.test(personId)) {
    errors.add('personId', 'FORMAT', 'Identifiant attendu : etu-0001, ens-0001 ou adm-0001.');
  }
  const firstName = name(input['firstName'], 'firstName', 'Le prénom', errors);
  const lastName = name(input['lastName'], 'lastName', 'Le nom', errors);
  const mail = email(input['email'], errors);
  const assigned = role(input['role'], errors);

  let departmentId: string | null = null;
  const rawDepartment = input['departmentId'];
  if (rawDepartment !== undefined && rawDepartment !== null && rawDepartment !== '') {
    if (typeof rawDepartment !== 'string' || !DEPARTMENT_ID_PATTERN.test(rawDepartment)) {
      errors.add('departmentId', 'FORMAT', 'Département attendu : dep-0001, dep-0002…');
    } else {
      departmentId = rawDepartment;
    }
  }
  errors.throwIfAny();
  return {
    personId: personId as string,
    firstName: firstName as string,
    lastName: lastName as string,
    email: mail as string,
    role: assigned as AssignableRole,
    departmentId,
  };
}

/** Corps de `PATCH /identity/accounts/{personId}` : au moins un champ. */
export function validateUpdateAccount(body: unknown): UpdateAccountInput {
  const input = asObject(body);
  const errors = new FieldErrors();
  rejectUnknown(input, ['firstName', 'lastName', 'email', 'role', 'enabled'], errors);
  const result: UpdateAccountInput = {};
  if ('firstName' in input) {
    const value = name(input['firstName'], 'firstName', 'Le prénom', errors);
    if (value) result.firstName = value;
  }
  if ('lastName' in input) {
    const value = name(input['lastName'], 'lastName', 'Le nom', errors);
    if (value) result.lastName = value;
  }
  if ('email' in input) {
    const value = email(input['email'], errors);
    if (value) result.email = value;
  }
  if ('role' in input) {
    const value = role(input['role'], errors);
    if (value) result.role = value;
  }
  if ('enabled' in input) {
    if (typeof input['enabled'] !== 'boolean') {
      errors.add('enabled', 'TYPE', 'Valeur attendue : true ou false.');
    } else {
      result.enabled = input['enabled'];
    }
  }
  if (errors.list.length === 0 && Object.keys(input).length === 0) {
    errors.add('body', 'REQUIRED', 'Indiquez au moins un champ à modifier.');
  }
  errors.throwIfAny();
  return result;
}

export function integer(
  raw: unknown,
  path: string,
  fallback: number,
  min: number,
  max: number,
  errors: FieldErrors,
): number {
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const value = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(value) || value < min || value > max) {
    errors.add(path, 'FORMAT', `Entier attendu entre ${min} et ${max}.`);
    return fallback;
  }
  return value;
}

/** Paramètres de `GET /identity/accounts` : `q`, `page` (≥ 1), `pageSize` (1 à 100). */
export function validateListQuery(query: Record<string, unknown>): ListAccountsQuery {
  const errors = new FieldErrors();
  const rawQ = query['q'];
  let q = '';
  if (rawQ !== undefined) {
    if (typeof rawQ !== 'string' || rawQ.length > 100) {
      errors.add('query.q', 'MAX_LENGTH', 'Recherche limitée à 100 caractères.');
    } else {
      q = rawQ.trim();
    }
  }
  const page = integer(query['page'], 'query.page', 1, 1, 10_000, errors);
  const pageSize = integer(
    query['pageSize'],
    'query.pageSize',
    DEFAULT_PAGE_SIZE,
    1,
    MAX_PAGE_SIZE,
    errors,
  );
  errors.throwIfAny();
  return { q, page, pageSize };
}

/** Corps de `PUT /identity/accounts/{personId}/roles` : remplacement complet. */
export function validateRoleAssignmentBody(body: unknown): PlatformRole[] {
  const input = asObject(body);
  const errors = new FieldErrors();
  rejectUnknown(input, ['roles'], errors);
  const raw = input['roles'];
  if (!Array.isArray(raw)) {
    errors.add(
      'roles',
      raw === undefined ? 'REQUIRED' : 'TYPE',
      'Le tableau des rôles est obligatoire.',
    );
  } else if (raw.some((value) => typeof value !== 'string')) {
    errors.add('roles', 'TYPE', 'Chaque rôle doit être une chaîne de caractères.');
  } else if (raw.some((value) => !isPlatformRole(value))) {
    errors.add('roles', 'FORMAT', `Rôles attendus : ${PLATFORM_ROLES.join(', ')}.`);
  }
  errors.throwIfAny();
  return canonicalRoles((raw as string[]).filter(isPlatformRole));
}

/** Identifiant de compte dans le chemin. */
export function validatePersonIdParam(personId: string): string {
  if (!/^(etu|ens|adm|tst)-[0-9]{4}$/.test(personId)) {
    throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, { personId });
  }
  return personId;
}
