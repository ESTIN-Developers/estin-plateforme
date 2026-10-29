import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '../errors/api.exception.js';
import { IS_PUBLIC_KEY } from './decorators.js';

/**
 * Guard global PROVISOIRE, « fermé par défaut ».
 *
 * Il occupe l'emplacement du guard de P1 (`@estin/identity-auth`) tant que celui-ci n'est pas livré :
 * - une route `@Public()` passe ;
 * - toute autre route est refusée, car aucun jeton ne peut encore être vérifié.
 *
 * Il ne doit jamais devenir plus permissif : le remplacer, pas l'assouplir.
 */
@Injectable()
export class ClosedByDefaultGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | undefined> }>();
    if (!request.headers.authorization?.startsWith('Bearer ')) {
      throw ApiException.fromCatalogue(ErrorCode.AUTH_TOKEN_MISSING);
    }
    throw ApiException.fromCatalogue(ErrorCode.AUTH_TOKEN_INVALID, {
      reason: 'Vérification des jetons pas encore branchée (en attente de @estin/identity-auth).',
    });
  }
}
