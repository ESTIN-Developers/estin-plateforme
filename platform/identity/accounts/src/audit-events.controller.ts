import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { ACCOUNT_MANAGER_ROLES } from './account.js';
import type { AuditEventPage } from './audit-store.js';
import { validateListAuditEventsQuery } from './audit-validation.js';
import { AuditEventsService } from './audit-events.service.js';

/**
 * `/api/v1/identity/audit-events` — consultation du journal d'audit (A1-06).
 * Réservé à `ACCOUNT_MANAGER_ROLES` : tout autre utilisateur reçoit 403 `AUTH_FORBIDDEN`.
 * Lecture seule : le journal ne se modifie ni ne s'efface par l'API.
 */
@Roles(...ACCOUNT_MANAGER_ROLES)
@Controller('identity/audit-events')
export class AuditEventsController {
  constructor(private readonly auditEvents: AuditEventsService) {}

  @Get()
  list(@Query() query: Record<string, unknown>): Promise<AuditEventPage> {
    return this.auditEvents.list(validateListAuditEventsQuery(query));
  }
}
