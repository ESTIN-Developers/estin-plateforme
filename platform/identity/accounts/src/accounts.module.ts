import { Module, type DynamicModule } from '@nestjs/common';
import { ACCOUNT_DIRECTORY, type AccountDirectory } from './account-directory.js';
import { AccountMutationLock } from './account-mutation-lock.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';
import { ACCOUNT_AUDIT_SINK, LoggerAccountAuditSink, type AccountAuditSink } from './audit.js';
import {
  CoreDataDepartmentAuthority,
  DEPARTMENT_AUTHORITY,
  resolveDepartmentAuthorityOptions,
  type DepartmentAuthority,
} from './department-authority.js';
import { KeycloakAccountDirectory } from './keycloak-account-directory.js';
import { resolveKeycloakDirectoryOptions } from './options.js';
import { RoleAssignmentsController } from './role-assignments.controller.js';
import { RoleAssignmentsService } from './role-assignments.service.js';

export interface IdentityAccountsModuleOptions {
  /** Annuaire ; par défaut Keycloak (variables `IDENTITY_*`). Les tests passent un annuaire en mémoire. */
  directory?: AccountDirectory;
  /** Journal des actions ; par défaut une ligne JSON par action dans les journaux. */
  audit?: AccountAuditSink;
  /** Autorité des départements (P2) ; par défaut l'API du référentiel (`CORE_DATA_API_URL`). */
  departmentAuthority?: DepartmentAuthority;
}

/**
 * API de gestion des comptes et d'attribution des rôles :
 * `/api/v1/identity/accounts` (A1-02) et `/api/v1/identity/roles`,
 * `/api/v1/identity/accounts/{personId}/roles` (A1-03).
 * À importer par l'application hôte, avec `IdentityAuthModule.forRoot()` (le guard global).
 */
@Module({})
export class IdentityAccountsModule {
  static forRoot(options: IdentityAccountsModuleOptions = {}): DynamicModule {
    return {
      module: IdentityAccountsModule,
      controllers: [AccountsController, RoleAssignmentsController],
      providers: [
        AccountsService,
        RoleAssignmentsService,
        AccountMutationLock,
        {
          provide: ACCOUNT_DIRECTORY,
          useFactory: () =>
            options.directory ?? new KeycloakAccountDirectory(resolveKeycloakDirectoryOptions()),
        },
        {
          provide: DEPARTMENT_AUTHORITY,
          useFactory: () =>
            options.departmentAuthority ??
            new CoreDataDepartmentAuthority(resolveDepartmentAuthorityOptions()),
        },
        options.audit
          ? { provide: ACCOUNT_AUDIT_SINK, useValue: options.audit }
          : { provide: ACCOUNT_AUDIT_SINK, useClass: LoggerAccountAuditSink },
      ],
      exports: [AccountsService, RoleAssignmentsService],
    };
  }
}
