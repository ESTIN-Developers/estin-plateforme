import { Inject, Injectable, Optional } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import {
  AUDIT_EVENT_STORE,
  type AuditEventPage,
  type AuditEventStore,
  type ListAuditEventsQuery,
} from './audit-store.js';

/**
 * Consultation du journal d'audit (A1-06). Le contrôle « administrateur seulement »
 * est fait par le guard (`@Roles`) ; ce service délègue au magasin branché dans le
 * module. Sans magasin (journalisation applicative par défaut), il répond 503
 * plutôt qu'une page vide qui ferait croire à un journal sans événement.
 */
@Injectable()
export class AuditEventsService {
  constructor(
    @Optional() @Inject(AUDIT_EVENT_STORE) private readonly store: AuditEventStore | undefined,
  ) {}

  async list(query: ListAuditEventsQuery): Promise<AuditEventPage> {
    if (!this.store) {
      throw ApiException.fromCatalogue(ErrorCode.SERVICE_UNAVAILABLE, { dependency: 'audit' });
    }
    return this.store.list(query);
  }
}
