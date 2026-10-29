import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ErrorCode,
  findCatalogueEntry,
  type ApiErrorBody,
  type ErrorDetail,
} from '@estin/shell-errors';
import type { AuthenticatedUser } from './authenticated-user.js';
import { AUTHENTICATED_KEY, IS_PUBLIC_KEY, ROLES_KEY } from './decorators.js';
import { KeyResolutionError } from './jwks.js';
import type { PlatformRole } from './roles.js';
import { TokenError, TokenVerifier } from './token-verifier.js';

interface AuthRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthenticatedUser;
}

/**
 * Guard global « fermé par défaut », à enregistrer comme `APP_GUARD` (fait par `IdentityAuthModule`).
 *
 * 1. `@Public()` : la route passe, sans jeton.
 * 2. Sinon un jeton valide est exigé (401 `AUTH_TOKEN_MISSING` / `_INVALID` / `_EXPIRED`).
 * 3. Puis il faut `@Roles(...)` avec au moins un rôle de l'utilisateur, ou `@Authenticated()`.
 *    Une route sans annotation est refusée (403 `AUTH_FORBIDDEN`) : l'oubli ferme, il n'ouvre jamais.
 */
@Injectable()
export class IdentityAuthGuard implements CanActivate {
  private readonly logger = new Logger('IdentityAuthGuard');

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }
    if (context.getType() !== 'http') {
      throw authError(ErrorCode.AUTH_FORBIDDEN, { reason: 'Contexte non HTTP.' });
    }

    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = extractBearerToken(request.headers['authorization']);
    if (!token) {
      throw authError(ErrorCode.AUTH_TOKEN_MISSING);
    }
    const user = await this.verify(token);
    request.user = user;

    const roles = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(ROLES_KEY, targets);
    if (roles === undefined) {
      if (this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_KEY, targets)) {
        return true;
      }
      throw authError(ErrorCode.AUTH_FORBIDDEN, {
        reason: "Aucun rôle n'est autorisé sur cette route (fermé par défaut).",
      });
    }
    if (!roles.some((role) => user.roles.includes(role))) {
      throw authError(ErrorCode.AUTH_FORBIDDEN, { requiredRoles: roles });
    }
    return true;
  }

  private async verify(token: string): Promise<AuthenticatedUser> {
    try {
      return await this.verifier.verify(token);
    } catch (error) {
      if (error instanceof TokenError) {
        throw error.kind === 'expired'
          ? authError(ErrorCode.AUTH_TOKEN_EXPIRED)
          : authError(ErrorCode.AUTH_TOKEN_INVALID, { reason: error.reason });
      }
      if (error instanceof KeyResolutionError) {
        this.logger.error(error.message);
        throw authError(ErrorCode.SERVICE_UNAVAILABLE, { dependency: 'keycloak' });
      }
      throw error;
    }
  }
}

/** Jeton de l'en-tête `Authorization: Bearer <jeton>`, ou `undefined`. */
export function extractBearerToken(header: string | string[] | undefined): string | undefined {
  if (typeof header !== 'string') {
    return undefined;
  }
  const match = /^Bearer +([A-Za-z0-9_\-.]+)$/i.exec(header.trim());
  return match?.[1];
}

/** Erreur au format commun `{ code, message, detail }`, avec le statut et le message du catalogue. */
function authError(code: ErrorCode, detail?: ErrorDetail): HttpException {
  const entry = findCatalogueEntry(code);
  if (!entry) {
    throw new Error(`Code absent du catalogue : ${code}`);
  }
  const body: ApiErrorBody =
    detail === undefined
      ? { code, message: entry.message }
      : { code, message: entry.message, detail };
  return new HttpException(body, entry.status);
}
