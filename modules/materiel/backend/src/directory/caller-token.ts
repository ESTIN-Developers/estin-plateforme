import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import { extractBearerToken } from '@estin/identity-auth';

const callerTokens = new AsyncLocalStorage<string | undefined>();

export const runWithCallerToken = <T>(token: string | undefined, fn: () => T): T =>
  callerTokens.run(token, fn);
export const currentCallerToken = (): string | undefined => callerTokens.getStore();

/**
 * Garde le jeton de l'appelant le temps de la requête : le référentiel (P2) applique ainsi ses propres
 * règles de portée. Le jeton n'est ni journalisé ni stocké ; le guard de P1 le vérifie ensuite.
 */
@Injectable()
export class CallerTokenMiddleware implements NestMiddleware {
  use(
    request: { headers: Record<string, string | string[] | undefined> },
    _response: unknown,
    next: () => void,
  ): void {
    runWithCallerToken(extractBearerToken(request.headers['authorization']), next);
  }
}
