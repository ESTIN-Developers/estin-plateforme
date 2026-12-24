'use client';

import { useActionState } from 'react';
import { Alert, Button, TextField } from '@estin/shell-ui';
import { ALLOWED_EMAIL_DOMAIN, ROLE_CATALOG, ROLE_LABELS } from '@estin/identity-core';
import {
  createAccountAction,
  setAccountEnabledAction,
  updateAccountAction,
  updateAccountRolesAction,
} from './actions';
import { ASSIGNABLE_ROLES, type AccountView } from './accounts-api';
import { INITIAL_FORM_STATE, type AccountFormState } from './form-state';

type FormAction = (state: AccountFormState, form: FormData) => Promise<AccountFormState>;

function RoleSelect({
  value,
  error,
}: {
  value?: string | null | undefined;
  error?: string | undefined;
}) {
  return (
    <div className="ds-field">
      <label className="ds-field__label" htmlFor="identity-account-role">
        Rôle <span className="ds-field__required">(obligatoire)</span>
      </label>
      <select
        id="identity-account-role"
        name="role"
        className="ds-field__input"
        defaultValue={value ?? 'student'}
        required
        aria-invalid={error ? true : undefined}
      >
        {ASSIGNABLE_ROLES.map((role) => (
          <option key={role} value={role}>
            {ROLE_LABELS[role]}
          </option>
        ))}
      </select>
      {error && (
        <span className="ds-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function StatusMessage({ state }: { state: AccountFormState }) {
  if (state.status === 'idle' || !state.message || state.temporaryPassword) return null;
  return <Alert tone={state.status === 'success' ? 'success' : 'error'}>{state.message}</Alert>;
}

/** Création d'un compte ; affiche une seule fois le mot de passe provisoire. */
export function CreateAccountForm({ action = createAccountAction }: { action?: FormAction }) {
  const [state, formAction, pending] = useActionState(action, INITIAL_FORM_STATE);
  const errors = state.fieldErrors ?? {};
  const values = state.status === 'error' ? (state.values ?? {}) : {};
  return (
    <>
      {state.temporaryPassword && state.account && (
        <Alert tone="success" title={state.message}>
          <p>
            Mot de passe provisoire de {state.account.email} :{' '}
            <code className="identity-temporary-password">{state.temporaryPassword}</code>
          </p>
          <p>
            Communiquez-le à la personne par un moyen sûr : il ne sera plus affiché. Elle devra
            choisir son propre mot de passe à la première connexion.
          </p>
        </Alert>
      )}
      <StatusMessage state={state} />
      <form action={formAction} className="identity-account-form" noValidate>
        <TextField
          label="Identifiant ESTIN"
          name="personId"
          hint="etu-0001, ens-0001 ou adm-0001 (identifiant du référentiel)"
          required
          defaultValue={values['personId']}
          error={errors['personId']}
        />
        <TextField
          label="Prénom"
          name="firstName"
          required
          defaultValue={values['firstName']}
          error={errors['firstName']}
        />
        <TextField
          label="Nom"
          name="lastName"
          required
          defaultValue={values['lastName']}
          error={errors['lastName']}
        />
        <TextField
          label="Adresse électronique"
          name="email"
          type="email"
          hint={`Adresse @${ALLOWED_EMAIL_DOMAIN}, unique`}
          required
          defaultValue={values['email']}
          error={errors['email']}
        />
        <RoleSelect value={values['role']} error={errors['role']} />
        <TextField
          label="Département"
          name="departmentId"
          hint="Facultatif : dep-0001, dep-0002…"
          defaultValue={values['departmentId']}
          error={errors['departmentId']}
        />
        <Button type="submit" loading={pending}>
          Créer le compte
        </Button>
      </form>
    </>
  );
}

/** Modification du nom et de l'adresse (les rôles ont leur propre formulaire, A1-03). */
export function EditAccountForm({
  account,
  action = updateAccountAction,
}: {
  account: AccountView;
  action?: FormAction;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_FORM_STATE);
  const errors = state.fieldErrors ?? {};
  const current = state.account ?? account;
  const values = state.status === 'error' ? (state.values ?? {}) : {};
  return (
    <form action={formAction} className="identity-account-form" noValidate>
      <StatusMessage state={state} />
      <input type="hidden" name="personId" value={account.personId} />
      <TextField
        label="Prénom"
        name="firstName"
        required
        defaultValue={values['firstName'] ?? current.firstName}
        error={errors['firstName']}
      />
      <TextField
        label="Nom"
        name="lastName"
        required
        defaultValue={values['lastName'] ?? current.lastName}
        error={errors['lastName']}
      />
      <TextField
        label="Adresse électronique"
        name="email"
        type="email"
        hint={`Adresse @${ALLOWED_EMAIL_DOMAIN}, unique`}
        required
        defaultValue={values['email'] ?? current.email}
        error={errors['email']}
      />
      <Button type="submit" loading={pending}>
        Enregistrer
      </Button>
    </form>
  );
}

/** Attribution des rôles (A1-03) ; les permissions découlent des rôles cochés. */
export function AccountRolesForm({
  account,
  action = updateAccountRolesAction,
}: {
  account: AccountView;
  action?: FormAction;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_FORM_STATE);
  const errors = state.fieldErrors ?? {};
  const currentRoles = state.roles ?? account.roles;
  return (
    <form action={formAction} className="identity-account-form identity-account-roles" noValidate>
      <h2>Rôles et permissions</h2>
      <p className="ds-field__hint">
        Les permissions sont déduites des rôles. Un changement effectif ferme les sessions du compte
        ; le jeton d’accès déjà émis reste valable 5 minutes au plus.
      </p>
      <StatusMessage state={state} />
      <input type="hidden" name="personId" value={account.personId} />
      <fieldset key={currentRoles.join(',')} className="identity-account-roles__choices">
        <legend>Rôles applicatifs</legend>
        {ROLE_CATALOG.map((role) => (
          <label key={role.code} className="identity-account-roles__choice">
            <input
              type="checkbox"
              name="roles"
              value={role.code}
              defaultChecked={currentRoles.includes(role.code)}
            />
            <span>
              <strong>{role.label}</strong> — {role.description}
            </span>
          </label>
        ))}
      </fieldset>
      {errors['roles'] && (
        <span className="ds-field__error" role="alert">
          {errors['roles']}
        </span>
      )}
      <Button type="submit" loading={pending}>
        Enregistrer les rôles
      </Button>
    </form>
  );
}

/** Désactiver / réactiver. Un administrateur ne peut pas désactiver son propre compte. */
export function AccountStatusForm({
  account,
  isSelf,
  action = setAccountEnabledAction,
}: {
  account: AccountView;
  isSelf: boolean;
  action?: FormAction;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_FORM_STATE);
  const enabled = state.account?.enabled ?? account.enabled;
  return (
    <form action={formAction} className="identity-account-status">
      <StatusMessage state={state} />
      <p>
        État : <strong>{enabled ? 'actif' : 'désactivé'}</strong>
      </p>
      <input type="hidden" name="personId" value={account.personId} />
      <input type="hidden" name="enabled" value={enabled ? 'false' : 'true'} />
      {enabled ? (
        <>
          <Button type="submit" variant="danger" loading={pending} disabled={isSelf}>
            Désactiver le compte
          </Button>
          {isSelf && (
            <p className="ds-field__hint">Vous ne pouvez pas désactiver votre propre compte.</p>
          )}
        </>
      ) : (
        <Button type="submit" variant="secondary" loading={pending}>
          Réactiver le compte
        </Button>
      )}
    </form>
  );
}
