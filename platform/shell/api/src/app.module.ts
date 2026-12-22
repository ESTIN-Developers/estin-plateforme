import { Module } from '@nestjs/common';
import { IdentityApiModule, IdentityAuthModule } from '@estin/identity-auth';
import { IdentityAccountsModule } from '@estin/identity-accounts';
import { ShellController } from './shell.controller.js';
import { BUSINESS_MODULES } from './modules.js';

@Module({
  imports: [
    // Guard global « fermé par défaut » de P1 (remplace le guard provisoire de ShellAuthModule) :
    // vérifie le jeton Keycloak, @Public(), @Roles(...). Configuration : variables IDENTITY_*.
    IdentityAuthModule.forRoot(),
    // GET /api/v1/identity/me et /health (P1).
    IdentityApiModule,
    // /api/v1/identity/accounts (A1-02) ; exige IDENTITY_ADMIN_CLIENT_SECRET, sinon 503.
    IdentityAccountsModule.forRoot(),
    ...BUSINESS_MODULES,
  ],
  controllers: [ShellController],
})
export class AppModule {}
