import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  extractBearerToken,
  type AuthenticatedUser,
} from '@estin/identity-auth';
import { getRequestId } from '@estin/shell-nest';
import { ACCOUNT_MANAGER_ROLES, type Account, type AccountPage } from './account.js';
import {
  validateCreateAccount,
  validateListQuery,
  validatePersonIdParam,
  validateUpdateAccount,
} from './account-validation.js';
import { AccountsService, type CreatedAccount } from './accounts.service.js';

interface RequestWithHeaders {
  headers: Record<string, string | string[] | undefined>;
}

/**
 * `/api/v1/identity/accounts` — gestion des comptes (A1-02).
 * Réservé à `ACCOUNT_MANAGER_ROLES` : tout autre utilisateur reçoit 403 `AUTH_FORBIDDEN`.
 * Pas de suppression : un compte se désactive (`PATCH … { "enabled": false }`).
 */
@Roles(...ACCOUNT_MANAGER_ROLES)
@Controller('identity/accounts')
export class AccountsController {
  constructor(@Inject(AccountsService) private readonly accounts: AccountsService) {}

  @Get()
  list(@Query() query: Record<string, unknown>): Promise<AccountPage> {
    return this.accounts.list(validateListQuery(query));
  }

  @Post()
  @HttpCode(201)
  create(
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithHeaders,
  ): Promise<CreatedAccount> {
    const accessToken = extractBearerToken(request.headers['authorization']);
    return this.accounts.create(validateCreateAccount(body), {
      actor,
      requestId: getRequestId(request),
      ...(accessToken ? { accessToken } : {}),
    });
  }

  @Get(':personId')
  get(@Param('personId') personId: string): Promise<Account> {
    return this.accounts.get(validatePersonIdParam(personId));
  }

  @Patch(':personId')
  update(
    @Param('personId') personId: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithHeaders,
  ): Promise<Account> {
    const accessToken = extractBearerToken(request.headers['authorization']);
    return this.accounts.update(validatePersonIdParam(personId), validateUpdateAccount(body), {
      actor,
      requestId: getRequestId(request),
      ...(accessToken ? { accessToken } : {}),
    });
  }
}
