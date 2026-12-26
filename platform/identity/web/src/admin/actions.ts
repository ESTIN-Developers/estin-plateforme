'use server';

import { redirect } from 'next/navigation';
import { isPlatformRole, type PlatformRole } from '@estin/identity-core';
import { DEFAULT_PATHS } from '../config';
import { getAccessToken } from '../next';
import { AccountsApiError, createAccountsApi, DEFAULT_IDENTITY_API_URL } from './accounts-api';
import { errorState, formValues, type AccountFormState } from './form-state';

/*
 * Actions serveur des pages d'administration des comptes (A1-02). Elles s'exécutent sur le
 * serveur de la coque, avec le jeton de la session : le navigateur ne voit ni le jeton ni l'API.
 * Les droits sont vérifiés par l'API (403 pour qui n'est pas administrateur).
 */

async function accountsApi() {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    redirect(`${DEFAULT_PATHS.loginPage}?erreur=session-ended`);
  }
  return createAccountsApi({
    baseUrl: process.env['IDENTITY_API_URL'] ?? DEFAULT_IDENTITY_API_URL,
    accessToken,
  });
}

function sessionLost(error: unknown): boolean {
  return error instanceof AccountsApiError && error.status === 401;
}

const CREATE_FIELDS = ['personId', 'firstName', 'lastName', 'email', 'role', 'departmentId'];
const UPDATE_FIELDS = ['firstName', 'lastName', 'email'];

/** Création : renvoie le mot de passe provisoire à afficher une fois. */
export async function createAccountAction(
  _previous: AccountFormState,
  form: FormData,
): Promise<AccountFormState> {
  const values = formValues(form, CREATE_FIELDS);
  const api = await accountsApi();
  try {
    const { account, temporaryPassword } = await api.create({
      personId: values['personId'] ?? '',
      firstName: values['firstName'] ?? '',
      lastName: values['lastName'] ?? '',
      email: values['email'] ?? '',
      role: values['role'] ?? '',
      departmentId: values['departmentId'] || null,
    });
    return {
      status: 'success',
      message: `Compte ${account.personId} créé.`,
      account,
      temporaryPassword,
    };
  } catch (error) {
    if (sessionLost(error)) redirect(`${DEFAULT_PATHS.loginPage}?erreur=session-ended`);
    return errorState(error, values);
  }
}

/** Modification du nom, du prénom ou de l'adresse. */
export async function updateAccountAction(
  _previous: AccountFormState,
  form: FormData,
): Promise<AccountFormState> {
  const personId = String(form.get('personId') ?? '');
  const values = formValues(form, UPDATE_FIELDS);
  const api = await accountsApi();
  try {
    const account = await api.update(personId, values);
    return { status: 'success', message: 'Modifications enregistrées.', account };
  } catch (error) {
    if (sessionLost(error)) redirect(`${DEFAULT_PATHS.loginPage}?erreur=session-ended`);
    return errorState(error, values);
  }
}

/** Remplacement complet des rôles d'un compte (A1-03). */
export async function updateAccountRolesAction(
  _previous: AccountFormState,
  form: FormData,
): Promise<AccountFormState> {
  const personId = String(form.get('personId') ?? '');
  const roles = form
    .getAll('roles')
    .filter((value): value is string => typeof value === 'string')
    .filter(isPlatformRole) as PlatformRole[];
  const api = await accountsApi();
  try {
    const result = await api.updateRoles(personId, roles);
    return {
      status: 'success',
      message: 'Rôles enregistrés. Les sessions du compte ont été fermées.',
      roles: result.roles,
    };
  } catch (error) {
    if (sessionLost(error)) redirect(`${DEFAULT_PATHS.loginPage}?erreur=session-ended`);
    return errorState(error);
  }
}

/** Désactivation (`enabled=false`) ou réactivation (`enabled=true`). */
export async function setAccountEnabledAction(
  _previous: AccountFormState,
  form: FormData,
): Promise<AccountFormState> {
  const personId = String(form.get('personId') ?? '');
  const enabled = form.get('enabled') === 'true';
  const api = await accountsApi();
  try {
    const account = await api.update(personId, { enabled });
    return {
      status: 'success',
      message: enabled ? 'Compte réactivé.' : 'Compte désactivé : ses sessions ont été fermées.',
      account,
    };
  } catch (error) {
    if (sessionLost(error)) redirect(`${DEFAULT_PATHS.loginPage}?erreur=session-ended`);
    return errorState(error);
  }
}
