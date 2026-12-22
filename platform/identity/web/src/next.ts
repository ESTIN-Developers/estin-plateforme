/**
 * Branchement dans la coque Next.js (P3). Trois usages :
 *
 * 1. Routes : `app/connexion/demarrer/route.ts` → `export const { GET, POST } = identityRoutes.login;`
 *    (idem `callback` sur `/connexion/retour`, `logout` sur `/deconnexion`).
 * 2. Proxy (`src/proxy.ts`, ex-middleware) : `export const proxy = createIdentityProxy();`
 * 3. Composants serveur : `const user = await requireUser();`
 *
 * Code serveur uniquement : ne jamais l'importer dans un composant `'use client'`.
 */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse, type NextRequest } from 'next/server';
import type { AuthenticatedUser } from '@estin/identity-core';
import { resolveIdentityWebConfig, type IdentityWebConfig } from './config';
import {
  createIdentityWeb,
  type IdentityWeb,
  type IdentityWebDependencies,
  type WebSession,
} from './identity-web';
import {
  DEFAULT_ROLE_RULES,
  forbiddenResponse,
  requiredRolesFor,
  type RoleRule,
} from './role-rules';

let instance: IdentityWeb | undefined;

/** Remplace la configuration lue dans l'environnement (tests, configuration particulière). */
export function configureIdentityWeb(
  overrides: Partial<IdentityWebConfig> = {},
  dependencies: IdentityWebDependencies = {},
): IdentityWeb {
  instance = createIdentityWeb(resolveIdentityWebConfig(overrides), dependencies);
  return instance;
}

/** Instance partagée, créée à la première utilisation à partir des variables `IDENTITY_*`. */
export function identityWeb(): IdentityWeb {
  instance ??= createIdentityWeb(resolveIdentityWebConfig());
  return instance;
}

/** Gestionnaires de route à réexporter tels quels par la coque. */
export const identityRoutes = {
  login: {
    GET: (request: Request) => identityWeb().login(request),
    POST: (request: Request) => identityWeb().login(request),
  },
  callback: { GET: (request: Request) => identityWeb().callback(request) },
  logout: { POST: (request: Request) => identityWeb().logout(request) },
};

/**
 * Chemins accessibles sans session. `/*` en fin = le chemin et tout ce qui est en dessous.
 * `/api/*` est exclu : les API sont protégées par le guard NestJS (jeton Bearer, 401/403).
 */
export const DEFAULT_PUBLIC_PATHS: readonly string[] = [
  '/',
  '/connexion/*',
  '/deconnexion',
  '/api/*',
  '/_next/*',
  '/favicon.ico',
  '/robots.txt',
];

export interface IdentityProxyOptions {
  /** Remplace `DEFAULT_PUBLIC_PATHS`. Tout autre chemin exige une session. */
  publicPaths?: readonly string[];
  /** Pages réservées à certains rôles ; remplace `DEFAULT_ROLE_RULES` (`/administration/*`). */
  roleRules?: readonly RoleRule[];
}

export function isPublicPath(pathname: string, publicPaths: readonly string[]): boolean {
  return publicPaths.some((pattern) =>
    pattern.endsWith('/*')
      ? pathname === pattern.slice(0, -2) || pathname.startsWith(pattern.slice(0, -1))
      : pathname === pattern,
  );
}

/**
 * Proxy Next.js « fermé par défaut » : toute page hors `publicPaths` exige une session.
 * Sans session : redirection vers `/connexion?retour=…` (ou 401 JSON si la requête attend du JSON).
 * Avec session mais sans le rôle exigé par `roleRules` : 403.
 * Renouvelle le jeton d'accès quand il arrive à expiration ; si Keycloak refuse (compte désactivé,
 * déconnexion ailleurs), la session est effacée.
 */
export function createIdentityProxy(options: IdentityProxyOptions = {}) {
  const publicPaths = options.publicPaths ?? DEFAULT_PUBLIC_PATHS;
  const roleRules = options.roleRules ?? DEFAULT_ROLE_RULES;
  return async function proxy(request: NextRequest): Promise<NextResponse> {
    if (isPublicPath(request.nextUrl.pathname, publicPaths)) {
      return NextResponse.next();
    }
    const identity = identityWeb();
    const result = await identity.authenticate(request);
    if (result.status === 'anonymous') {
      const response = identity.unauthenticatedResponse(request, result);
      return new NextResponse(response.body, response);
    }
    const required = requiredRolesFor(request.nextUrl.pathname, roleRules);
    if (required && !required.some((role) => result.session.user.roles.includes(role))) {
      const response = forbiddenResponse(request, required);
      const forbidden = new NextResponse(response.body, response);
      for (const cookie of result.setCookies) {
        forbidden.headers.append('Set-Cookie', cookie);
      }
      return forbidden;
    }
    // Les composants serveur de cette requête lisent la session renouvelée.
    const headers = new Headers(request.headers);
    headers.set('cookie', result.cookieHeader);
    const response = NextResponse.next({ request: { headers } });
    for (const cookie of result.setCookies) {
      response.headers.append('Set-Cookie', cookie);
    }
    return response;
  };
}

/** Session courante (composant serveur, action serveur, route) ; `undefined` si absente ou expirée. */
export async function getSession(): Promise<WebSession | undefined> {
  const store = await cookies();
  const header = store
    .getAll()
    .map((cookie) => `${cookie.name}=${encodeURIComponent(cookie.value)}`)
    .join('; ');
  return identityWeb().readSession(header);
}

/** Utilisateur connecté, ou `undefined`. */
export async function getCurrentUser(): Promise<AuthenticatedUser | undefined> {
  return (await getSession())?.user;
}

/** Utilisateur connecté ; sinon redirection vers la page de connexion. */
export async function requireUser(returnTo?: string): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    const { paths } = identityWeb().config;
    const query = returnTo ? `?retour=${encodeURIComponent(returnTo)}` : '';
    redirect(`${paths.loginPage}${query}`);
  }
  return user;
}

/**
 * Jeton d'accès pour appeler l'API NestJS depuis le serveur de la coque
 * (`Authorization: Bearer …`). Ne jamais le transmettre au navigateur.
 */
export async function getAccessToken(): Promise<string | undefined> {
  return (await getSession())?.accessToken;
}
