import { Module, type DynamicModule } from '@nestjs/common';
import {
  IdentityApiModule,
  IdentityAuthModule,
  type IdentityAuthModuleOptions,
} from '@estin/identity-auth';
import { PfeModule } from '../pfe.module.js';

/**
 * Application NestJS autonome de l'API PFE, démarrée par `main.ts` :
 * - guard global de P1, « fermé par défaut » (jetons Keycloak, variables `IDENTITY_*`) ;
 * - routes de P1 `/api/v1/identity/health` et `/me` ;
 * - le module PFE (`/api/v1/pfe/…`).
 * Le préfixe `/api/v1` et le format d'erreur commun viennent de `configureApp` (`@estin/shell-nest`).
 */
@Module({})
export class PfeAppModule {
  /**
   * `auth` : options de `IdentityAuthModule.forRoot` ; par défaut, les variables d'environnement.
   * Les tests passent `createTestTokenIssuer().moduleOptions` (`@estin/identity-auth/testing`).
   */
  static forRoot(auth: IdentityAuthModuleOptions = {}): DynamicModule {
    return {
      module: PfeAppModule,
      imports: [IdentityAuthModule.forRoot(auth), IdentityApiModule, PfeModule],
    };
  }
}
