import { Controller, Get, Module } from '@nestjs/common';
import type { AuthenticatedUser } from './authenticated-user.js';
import { Authenticated, CurrentUser, Public } from './decorators.js';

/** Routes propres à P1 : /api/v1/identity/… */
@Controller('identity')
export class IdentityController {
  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Profil issu du jeton : utile à la coque et pour déboguer ses droits. */
  @Authenticated()
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}

/** Expose `GET /api/v1/identity/me` et `/health`. À importer par l'application hôte. */
@Module({ controllers: [IdentityController] })
export class IdentityApiModule {}
