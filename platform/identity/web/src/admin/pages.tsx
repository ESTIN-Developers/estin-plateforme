import { notFound, redirect } from 'next/navigation';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { ROLE_LABELS, type AuthenticatedUser } from '@estin/identity-core';
import { DEFAULT_PATHS } from '../config';
import { getAccessToken, requireUser } from '../next';
import {
  AccountsApiError,
  createAccountsApi,
  DEFAULT_IDENTITY_API_URL,
  type AccountPageView,
  type AccountView,
  type AccountsApi,
} from './accounts-api';
import { AccountRolesForm, AccountStatusForm, CreateAccountForm, EditAccountForm } from './forms';

/** Chemin des pages d'administration des comptes dans la coque. */
export const ADMIN_ACCOUNTS_PATH = '/administration/comptes';

export interface AdminPageDependencies {
  /** Remplace l'utilisateur et l'API (tests). */
  user?: AuthenticatedUser;
  api?: AccountsApi;
}

async function context(
  returnTo: string,
  deps: AdminPageDependencies,
): Promise<{ user: AuthenticatedUser; api: AccountsApi }> {
  const user = deps.user ?? (await requireUser(returnTo));
  if (deps.api) return { user, api: deps.api };
  const accessToken = await getAccessToken();
  if (!accessToken) redirect(`${DEFAULT_PATHS.loginPage}?erreur=session-ended`);
  return {
    user,
    api: createAccountsApi({
      baseUrl: process.env['IDENTITY_API_URL'] ?? DEFAULT_IDENTITY_API_URL,
      accessToken,
    }),
  };
}

function ApiErrorAlert({ error }: { error: unknown }) {
  if (error instanceof AccountsApiError && error.status === 403) {
    return (
      <Alert tone="error" title="Accès refusé">
        La gestion des comptes est réservée aux administrateurs.
      </Alert>
    );
  }
  return (
    <Alert tone="error">
      {error instanceof AccountsApiError ? error.message : 'Une erreur inattendue est survenue.'}
    </Alert>
  );
}

const roleLabel = (account: AccountView) =>
  account.roles.length > 0 ? account.roles.map((r) => ROLE_LABELS[r]).join(', ') : 'Aucun';

function pageHref(q: string, page: number): string {
  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (page > 1) query.set('page', String(page));
  return query.size > 0 ? `${ADMIN_ACCOUNTS_PATH}?${query}` : ADMIN_ACCOUNTS_PATH;
}

/** `/administration/comptes` : liste, recherche (nom, adresse), pagination. */
export async function AccountsPage({
  searchParams,
  deps = {},
}: {
  searchParams: { q?: string | undefined; page?: string | undefined };
  deps?: AdminPageDependencies;
}) {
  const q = (searchParams.q ?? '').slice(0, 100);
  const page = Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1);
  const { api } = await context(ADMIN_ACCOUNTS_PATH, deps);
  let result: AccountPageView | undefined;
  let failure: unknown;
  try {
    result = await api.list({ q, page, pageSize: 20 });
  } catch (error) {
    failure = error;
  }
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  return (
    <section className="identity-admin">
      <PageHeader
        title="Comptes"
        description="Créer, modifier, attribuer les rôles et désactiver les comptes de la plateforme."
        actions={
          <a className="ds-button ds-button--primary" href={`${ADMIN_ACCOUNTS_PATH}/nouveau`}>
            Nouveau compte
          </a>
        }
      />
      <form
        method="get"
        action={ADMIN_ACCOUNTS_PATH}
        role="search"
        className="identity-admin__search"
      >
        <TextField
          label="Rechercher"
          name="q"
          defaultValue={q}
          hint="Nom, prénom ou adresse électronique"
        />
        <Button type="submit" variant="secondary">
          Rechercher
        </Button>
      </form>
      {failure !== undefined && <ApiErrorAlert error={failure} />}
      {result && (
        <>
          <DataTable<AccountView>
            caption={`${result.total} compte${result.total > 1 ? 's' : ''}`}
            rows={result.items}
            getRowKey={(a) => a.personId}
            emptyMessage="Aucun compte ne correspond à la recherche."
            columns={[
              {
                key: 'name',
                header: 'Nom',
                render: (a) => (
                  <a
                    href={`${ADMIN_ACCOUNTS_PATH}/${a.personId}`}
                  >{`${a.lastName} ${a.firstName}`}</a>
                ),
              },
              { key: 'personId', header: 'Identifiant' },
              { key: 'email', header: 'Adresse' },
              { key: 'roles', header: 'Rôles', render: roleLabel },
              {
                key: 'enabled',
                header: 'État',
                render: (a) =>
                  a.enabled
                    ? a.passwordChangeRequired
                      ? 'Actif (mot de passe provisoire)'
                      : 'Actif'
                    : 'Désactivé',
              },
            ]}
          />
          <nav aria-label="Pagination" className="identity-admin__pagination">
            {result.page > 1 && <a href={pageHref(q, result.page - 1)}>Page précédente</a>}
            <span>
              Page {result.page} sur {pages}
            </span>
            {result.page < pages && <a href={pageHref(q, result.page + 1)}>Page suivante</a>}
          </nav>
        </>
      )}
    </section>
  );
}

/** `/administration/comptes/nouveau`. */
export async function NewAccountPage({ deps = {} }: { deps?: AdminPageDependencies } = {}) {
  await context(`${ADMIN_ACCOUNTS_PATH}/nouveau`, deps);
  return (
    <section className="identity-admin">
      <PageHeader
        title="Nouveau compte"
        description="La personne recevra un mot de passe provisoire à changer à sa première connexion."
      />
      <CreateAccountForm />
      <p>
        <a href={ADMIN_ACCOUNTS_PATH}>Retour à la liste</a>
      </p>
    </section>
  );
}

/** `/administration/comptes/[personId]` : modifier, désactiver, réactiver. */
export async function EditAccountPage({
  personId,
  deps = {},
}: {
  personId: string;
  deps?: AdminPageDependencies;
}) {
  const { user, api } = await context(`${ADMIN_ACCOUNTS_PATH}/${personId}`, deps);
  let account: AccountView;
  try {
    account = await api.get(personId);
  } catch (error) {
    if (error instanceof AccountsApiError && error.status === 404) notFound();
    return (
      <section className="identity-admin">
        <PageHeader title="Compte" />
        <ApiErrorAlert error={error} />
      </section>
    );
  }
  return (
    <section className="identity-admin">
      <PageHeader
        title={`${account.firstName} ${account.lastName}`}
        description={`${account.personId} · ${roleLabel(account)}`}
      />
      <EditAccountForm account={account} />
      <AccountRolesForm account={account} />
      <AccountStatusForm account={account} isSelf={account.personId === user.personId} />
      <p>
        <a href={ADMIN_ACCOUNTS_PATH}>Retour à la liste</a>
      </p>
    </section>
  );
}
