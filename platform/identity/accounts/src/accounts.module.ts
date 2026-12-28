import { Module, type DynamicModule, type Provider } from '@nestjs/common';
import { ACCOUNT_DIRECTORY, type AccountDirectory } from './account-directory.js';
import { AccountMutationLock } from './account-mutation-lock.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';
import { ACCOUNT_AUDIT_SINK, LoggerAccountAuditSink, type AccountAuditSink } from './audit.js';
import {
  AUDIT_EVENT_STORE,
  IDENTITY_AUDIT_DATABASE_URL,
  type AuditEventStore,
} from './audit-store.js';
import { AuditEventsController } from './audit-events.controller.js';
import { AuditEventsService } from './audit-events.service.js';
import {
  CoreDataDepartmentAuthority,
  DEPARTMENT_AUTHORITY,
  resolveDepartmentAuthorityOptions,
  type DepartmentAuthority,
} from './department-authority.js';
import { KeycloakAccountDirectory } from './keycloak-account-directory.js';
import { resolveKeycloakDirectoryOptions } from './options.js';
import { PrismaAuditStore } from './prisma-audit-store.js';
import { RoleAssignmentsController } from './role-assignments.controller.js';
import { RoleAssignmentsService } from './role-assignments.service.js';

export interface IdentityAccountsModuleOptions {
  /** Annuaire ; par défaut Keycloak (variables `IDENTITY_*`). Les tests passent un annuaire en mémoire. */
  directory?: AccountDirectory;
  /** Journal des actions ; par défaut une ligne JSON par action dans les journaux. */
  audit?: AccountAuditSink;
  /**
   * Magasin persistant du journal d'audit (A1-06) : il reçoit les événements à la
   * place du journal applicatif (sauf si `audit` est aussi fourni) et sert
   * `GET /api/v1/identity/audit-events`. Les tests passent `InMemoryAuditStore`.
   */
  auditStore?: AuditEventStore;
  /**
   * URL PostgreSQL du journal d'audit (schéma `identity_audit`) : branche un
   * `PrismaAuditStore`. À défaut, `IDENTITY_AUDIT_DATABASE_URL` de l'environnement.
   * Sans magasin ni URL, l'API de consultation répond 503.
   */
  auditDatabaseUrl?: string;
  /** Autorité des départements (P2) ; par défaut l'API du référentiel (`CORE_DATA_API_URL`). */
  departmentAuthority?: DepartmentAuthority;
}

function auditProviders(options: IdentityAccountsModuleOptions): Provider[] {
  if (options.auditStore) {
    return [
      { provide: AUDIT_EVENT_STORE, useValue: options.auditStore },
      {
        provide: ACCOUNT_AUDIT_SINK,
        useValue: options.audit ?? options.auditStore,
      },
    ];
  }
  const databaseUrl = options.auditDatabaseUrl ?? process.env['IDENTITY_AUDIT_DATABASE_URL'];
  if (databaseUrl) {
    return [
      { provide: IDENTITY_AUDIT_DATABASE_URL, useValue: databaseUrl },
      PrismaAuditStore,
      { provide: AUDIT_EVENT_STORE, useExisting: PrismaAuditStore },
      {
        provide: ACCOUNT_AUDIT_SINK,
        useFactory: (store: PrismaAuditStore) => options.audit ?? store,
        inject: [PrismaAuditStore],
      },
    ];
  }
  return [
    {
      provide: ACCOUNT_AUDIT_SINK,
      ...(options.audit ? { useValue: options.audit } : { useClass: LoggerAccountAuditSink }),
    },
  ];
}

/**
 * API de gestion des comptes et d'attribution des rôles :
 * `/api/v1/identity/accounts` (A1-02), `/api/v1/identity/roles`,
 * `/api/v1/identity/accounts/{personId}/roles` (A1-03) et consultation du journal
 * d'audit : `/api/v1/identity/audit-events` (A1-06).
 * À importer par l'application hôte, avec `IdentityAuthModule.forRoot()` (le guard global).
 */
@Module({})
export class IdentityAccountsModule {
  static forRoot(options: IdentityAccountsModuleOptions = {}): DynamicModule {
    return {
      module: IdentityAccountsModule,
      controllers: [AccountsController, RoleAssignmentsController, AuditEventsController],
      providers: [
        AccountsService,
        RoleAssignmentsService,
        AuditEventsService,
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
        ...auditProviders(options),
      ],
      exports: [AccountsService, RoleAssignmentsService],
    };
  }
}
