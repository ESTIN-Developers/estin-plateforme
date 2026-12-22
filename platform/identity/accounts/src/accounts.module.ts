import { Module, type DynamicModule } from '@nestjs/common';
import { ACCOUNT_DIRECTORY, type AccountDirectory } from './account-directory.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';
import { ACCOUNT_AUDIT_SINK, LoggerAccountAuditSink, type AccountAuditSink } from './audit.js';
import { KeycloakAccountDirectory } from './keycloak-account-directory.js';
import { resolveKeycloakDirectoryOptions } from './options.js';

export interface IdentityAccountsModuleOptions {
  /** Annuaire ; par défaut Keycloak (variables `IDENTITY_*`). Les tests passent un annuaire en mémoire. */
  directory?: AccountDirectory;
  /** Journal des actions ; par défaut une ligne JSON par action dans les journaux. */
  audit?: AccountAuditSink;
}

/**
 * API de gestion des comptes : `/api/v1/identity/accounts` (A1-02).
 * À importer par l'application hôte, avec `IdentityAuthModule.forRoot()` (le guard global).
 */
@Module({})
export class IdentityAccountsModule {
  static forRoot(options: IdentityAccountsModuleOptions = {}): DynamicModule {
    return {
      module: IdentityAccountsModule,
      controllers: [AccountsController],
      providers: [
        AccountsService,
        {
          provide: ACCOUNT_DIRECTORY,
          useFactory: () =>
            options.directory ?? new KeycloakAccountDirectory(resolveKeycloakDirectoryOptions()),
        },
        options.audit
          ? { provide: ACCOUNT_AUDIT_SINK, useValue: options.audit }
          : { provide: ACCOUNT_AUDIT_SINK, useClass: LoggerAccountAuditSink },
      ],
      exports: [AccountsService],
    };
  }
}
