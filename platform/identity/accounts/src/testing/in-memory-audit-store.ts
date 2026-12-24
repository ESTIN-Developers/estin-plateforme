import type { AccountAuditEvent } from '../audit.js';
import type {
  AuditEventPage,
  AuditEventStore,
  ListAuditEventsQuery,
  StoredAuditEvent,
} from '../audit-store.js';

/**
 * Magasin du journal d'audit en mémoire (A1-06), pour les tests et les maquettes :
 * mêmes filtres et même ordre (plus récent d'abord) que le magasin Prisma.
 * Les identifiants sont séquentiels (`audit-0001`, …), sans persistance.
 */
export class InMemoryAuditStore implements AuditEventStore {
  readonly events: StoredAuditEvent[] = [];
  private counter = 0;

  async record(event: AccountAuditEvent): Promise<void> {
    this.counter += 1;
    this.events.push({
      id: `audit-${String(this.counter).padStart(4, '0')}`,
      action: event.action,
      actor: event.actor,
      target: event.target,
      changes: event.changes,
      occurredAt: event.at,
      ...(event.requestId ? { requestId: event.requestId } : {}),
    });
  }

  async list(query: ListAuditEventsQuery): Promise<AuditEventPage> {
    const from = query.from ? Date.parse(query.from) : undefined;
    const to = query.to ? Date.parse(query.to) : undefined;
    const filtered = this.events.filter((event) => {
      if (query.actor && event.actor !== query.actor) return false;
      if (query.target && event.target !== query.target) return false;
      if (query.action && event.action !== query.action) return false;
      const at = Date.parse(event.occurredAt);
      if (from !== undefined && at < from) return false;
      if (to !== undefined && at > to) return false;
      return true;
    });
    // Plus récent d'abord ; à horodatage égal, le dernier enregistré d'abord.
    const sorted = [...filtered].sort((a, b) => {
      const byDate = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
      return byDate !== 0 ? byDate : b.id.localeCompare(a.id);
    });
    const offset = (query.page - 1) * query.pageSize;
    return {
      items: sorted.slice(offset, offset + query.pageSize),
      page: query.page,
      pageSize: query.pageSize,
      total: sorted.length,
    };
  }
}
