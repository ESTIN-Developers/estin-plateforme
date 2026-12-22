import {
  ACCOUNT_MANAGER_ROLES,
  type AuthenticatedUser,
  type PlatformRole,
} from '@estin/identity-core';

/** Pages réservées à certains rôles. `/*` en fin = le chemin et tout ce qui est en dessous. */
export interface RoleRule {
  path: string;
  roles: readonly PlatformRole[];
}

/** Par défaut : l'administration des comptes (A1-02) est réservée à `ACCOUNT_MANAGER_ROLES`. */
export const DEFAULT_ROLE_RULES: readonly RoleRule[] = [
  { path: '/administration/*', roles: ACCOUNT_MANAGER_ROLES },
];

function matches(pathname: string, pattern: string): boolean {
  return pattern.endsWith('/*')
    ? pathname === pattern.slice(0, -2) || pathname.startsWith(pattern.slice(0, -1))
    : pathname === pattern;
}

/** Rôles exigés pour un chemin (première règle qui correspond), ou `undefined`. */
export function requiredRolesFor(
  pathname: string,
  rules: readonly RoleRule[] = DEFAULT_ROLE_RULES,
): readonly PlatformRole[] | undefined {
  return rules.find((rule) => matches(pathname, rule.path))?.roles;
}

/** Vrai si l'utilisateur peut ouvrir la page (au moins un des rôles exigés). */
export function isAllowedByRoles(
  pathname: string,
  user: AuthenticatedUser,
  rules: readonly RoleRule[] = DEFAULT_ROLE_RULES,
): boolean {
  const required = requiredRolesFor(pathname, rules);
  return !required || required.some((role) => user.roles.includes(role));
}

/** Réponse 403 : JSON au format commun pour une API, page simple sinon. */
export function forbiddenResponse(request: Request, required: readonly PlatformRole[]): Response {
  const url = new URL(request.url);
  const wantsJson =
    url.pathname.startsWith('/api/') ||
    (request.headers.get('accept') ?? '').includes('application/json');
  const message = "Vous n'avez pas les droits nécessaires pour cette action.";
  if (wantsJson) {
    return new Response(
      JSON.stringify({ code: 'AUTH_FORBIDDEN', message, detail: { requiredRoles: required } }),
      { status: 403, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Accès refusé</title><main style="font-family:system-ui;max-width:40rem;margin:4rem auto;padding:0 1rem"><h1>Accès refusé</h1><p>${message}</p><p><a href="/espace">Retour à mon espace</a></p></main></html>`;
  return new Response(html, {
    status: 403,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
