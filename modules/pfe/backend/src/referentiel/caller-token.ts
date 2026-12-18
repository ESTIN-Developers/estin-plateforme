import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import { extractBearerToken } from '@estin/identity-auth';

/**
 * Jeton de l'appelant, mémorisé le temps d'une requête HTTP du module : le ReferentielClient le
 * relaie au référentiel (P2), qui applique ses propres règles de portée (un étudiant ne lit que sa
 * fiche…). Le jeton n'est ni journalisé ni stocké.
 */
const callerTokens = new AsyncLocalStorage<string | undefined>();

/** Exécute `fn` avec ce jeton comme « jeton de l'appelant » (middleware, tests). */
export function runWithCallerToken<T>(token: string | undefined, fn: () => T): T {
  return callerTokens.run(token, fn);
}

/** Jeton de la requête en cours, ou `undefined` hors requête ou sans en-tête `Authorization`. */
export function currentCallerToken(): string | undefined {
  return callerTokens.getStore();
}

interface RequestWithHeaders {
  headers: Record<string, string | string[] | undefined>;
}

/**
 * Lit `Authorization: Bearer …` et ouvre le contexte de la requête. Il ne vérifie rien : le guard de
 * P1 (exécuté après les middlewares) refuse les jetons invalides avant tout appel au référentiel.
 * Branché sur les routes `pfe/…` par PfeModule.
 */
@Injectable()
export class CallerTokenMiddleware implements NestMiddleware {
  use(request: RequestWithHeaders, _response: unknown, next: () => void): void {
    runWithCallerToken(extractBearerToken(request.headers['authorization']), next);
  }
}
