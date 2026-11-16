import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { IdentityAuthGuard } from './identity-auth.guard.js';
import { RemoteJwks, type KeyResolver } from './jwks.js';
import {
  IDENTITY_AUTH_OPTIONS,
  resolveIdentityAuthOptions,
  type IdentityAuthOptions,
} from './options.js';
import { TokenVerifier } from './token-verifier.js';

export interface IdentityAuthModuleOptions extends Partial<IdentityAuthOptions> {
  /** Source des clés publiques ; par défaut, le JWKS de Keycloak. Les tests passent des clés fixes. */
  keys?: KeyResolver;
}

/**
 * Vérification des jetons et guard global « fermé par défaut ».
 * À importer UNE fois, par l'application hôte (P3) : `IdentityAuthModule.forRoot()`.
 * Configuration : variables `IDENTITY_*` (voir `resolveIdentityAuthOptions`), remplaçables ici.
 */
@Module({})
export class IdentityAuthModule {
  static forRoot(options: IdentityAuthModuleOptions = {}): DynamicModule {
    const { keys, ...overrides } = options;
    return {
      module: IdentityAuthModule,
      global: true,
      providers: [
        {
          provide: IDENTITY_AUTH_OPTIONS,
          useFactory: () => resolveIdentityAuthOptions(overrides),
        },
        {
          provide: TokenVerifier,
          useFactory: (resolved: IdentityAuthOptions) =>
            new TokenVerifier(resolved, keys ?? new RemoteJwks(resolved.jwksUrl)),
          inject: [IDENTITY_AUTH_OPTIONS],
        },
        { provide: APP_GUARD, useClass: IdentityAuthGuard },
      ],
      exports: [IDENTITY_AUTH_OPTIONS, TokenVerifier],
    };
  }
}
