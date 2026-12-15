import { Body, Controller, Get, Inject, Param, Put, Req } from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  extractBearerToken,
  type AuthenticatedUser,
} from '@estin/identity-auth';
import { getRequestId } from '@estin/shell-nest';
import { validatePersonIdParam, validateRoleAssignmentBody } from './account-validation.js';
import {
  RoleAssignmentsService,
  type AccountRoles,
  type RoleCatalogView,
} from './role-assignments.service.js';

interface RequestWithHeaders {
  headers: Record<string, string | string[] | undefined>;
}

function context(actor: AuthenticatedUser, request: RequestWithHeaders) {
  const accessToken = extractBearerToken(request.headers['authorization']);
  return {
    actor,
    requestId: getRequestId(request),
    ...(accessToken ? { accessToken } : {}),
  };
}

/**
 * `/api/v1/identity/roles` et `/api/v1/identity/accounts/{personId}/roles` (A1-03).
 * Le catalogue est en lecture seule ; l'attribution des rôles est réservée à `administration`.
 */
@Controller('identity')
export class RoleAssignmentsController {
  constructor(@Inject(RoleAssignmentsService) private readonly roles: RoleAssignmentsService) {}

  @Roles('administration')
  @Get('roles')
  catalog(): RoleCatalogView {
    return this.roles.getCatalog();
  }

  @Roles('administration', 'department-head')
  @Get('accounts/:personId/roles')
  get(
    @Param('personId') personId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithHeaders,
  ): Promise<AccountRoles> {
    return this.roles.getRoles(validatePersonIdParam(personId), context(actor, request));
  }

  @Roles('administration')
  @Put('accounts/:personId/roles')
  replace(
    @Param('personId') personId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithHeaders,
  ): Promise<AccountRoles> {
    return this.roles.replaceRoles(
      validatePersonIdParam(personId),
      validateRoleAssignmentBody(body),
      context(actor, request),
    );
  }
}
