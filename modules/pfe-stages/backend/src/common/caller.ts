import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { extractBearerToken, type AuthenticatedUser } from '@estin/identity-auth';

/** Personne qui appelle l'API, avec son jeton pour lire le référentiel en son nom. */
export interface Caller {
  personId: string;
  roles: readonly string[];
  token: string | undefined;
}

export const isAdmin = (caller: Caller) => caller.roles.includes('administration');
/** Un chef de département est aussi enseignant ; on accepte les deux rôles. */
export const isTeacher = (caller: Caller) =>
  caller.roles.includes('teacher') || caller.roles.includes('department-head');
export const isStudent = (caller: Caller) => caller.roles.includes('student');

export const CurrentCaller = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Caller => {
    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      headers: Record<string, string | string[] | undefined>;
    }>();
    if (!request.user) throw new Error('@CurrentCaller() utilisé sur une route publique.');
    return {
      personId: request.user.personId,
      roles: request.user.roles,
      token: extractBearerToken(request.headers['authorization']),
    };
  },
);
