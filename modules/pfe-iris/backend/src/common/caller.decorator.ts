import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { extractBearerToken, type AuthenticatedUser } from '@estin/identity-auth';

export interface RequestCaller {
  user: AuthenticatedUser;
  token: string;
}

/**
 * Injecte l'utilisateur authentifié (`@estin/identity-auth`) ainsi que son jeton Bearer afin de
 * le relayer vers le référentiel P2 (`CORE_DATA_URL`).
 */
export const Caller = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestCaller => {
    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser; headers: Record<string, string | string[]> }>();
    if (!request.user) {
      throw new Error('@Caller() utilisé sur une route sans jeton vérifié (route @Public ?).');
    }
    const header = request.headers['authorization'];
    const token = extractBearerToken(Array.isArray(header) ? header[0] : header);
    if (!token) {
      throw new Error('@Caller() : en-tête Authorization Bearer manquant.');
    }
    return { user: request.user, token };
  },
);
