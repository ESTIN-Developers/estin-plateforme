import { Injectable, Logger } from '@nestjs/common';
import { startOfDay, addDays } from '../common/dates.js';
import { skipTake, toPage, type Page } from '../common/pagination.js';
import { MaterielPrismaService, type Db } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type PersonRef } from '../directory/directory.client.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { JournalOutcome } from '../generated/prisma/enums.js';
import type { JournalAction } from './journal-actions.js';

export interface JournalInput {
  actorId: string;
  action: JournalAction;
  /** Objet concerné, lisible : référence, désignation, identifiant de membre. Jamais un nom. */
  object?: string;
  detail?: Prisma.InputJsonObject;
}

export interface JournalQuery {
  actorId?: string | undefined;
  action?: JournalAction | undefined;
  outcome?: JournalOutcome | undefined;
  from?: string | undefined;
  to?: string | undefined;
  page?: number | undefined;
}

export interface JournalEntryView {
  id: string;
  createdAt: string;
  actor: PersonRef;
  action: string;
  object: string | null;
  outcome: JournalOutcome;
  detail: unknown;
}

const REFUSAL_WINDOW_MS = 60_000;
const ACCESS_WINDOW_MS = 30 * 60_000;

/** Journal du module (US03), en ajout seul : un déclencheur PostgreSQL refuse tout autre changement. */
@Injectable()
export class JournalService {
  private readonly logger = new Logger('MaterielJournal');
  private readonly recentRefusals = new Map<string, number>();

  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
  ) {}

  /** Écriture réussie : inscrite dans la transaction de l'action (`db`), donc jamais l'une sans l'autre. */
  async record(db: Db, input: JournalInput): Promise<void> {
    await db.journalEntry.create({ data: { ...input, object: input.object ?? null } });
  }

  /**
   * Action refusée. Au plus une ligne par personne, action et motif chaque minute : une page qui
   * réessaie ne remplit pas le journal. Un échec d'écriture ne masque pas le refus lui-même.
   */
  async refused(
    actorId: string,
    action: JournalAction,
    request: { method: string; originalUrl: string },
    code: string,
  ): Promise<void> {
    const now = Date.now();
    for (const [key, at] of this.recentRefusals) {
      if (now - at > REFUSAL_WINDOW_MS) this.recentRefusals.delete(key);
    }
    const path = request.originalUrl.split('?')[0] ?? '';
    const key = `${actorId} ${action} ${code} ${path}`;
    if (this.recentRefusals.has(key)) return;
    this.recentRefusals.set(key, now);
    try {
      await this.prisma.journalEntry.create({
        data: {
          actorId,
          action,
          outcome: 'refused',
          object: `${request.method} ${path}`.slice(0, 250),
          detail: { code },
        },
      });
    } catch (error) {
      this.logger.error(`Refus non journalisé : ${String(error)}`);
    }
  }

  /** « Accès au module » : au plus une ligne par personne toutes les 30 minutes. Pas une connexion. */
  async moduleAccess(actorId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(4101, hashtext(${actorId}))`;
      const recent = await tx.journalEntry.findFirst({
        where: {
          actorId,
          action: 'module.access',
          createdAt: { gt: new Date(Date.now() - ACCESS_WINDOW_MS) },
        },
        select: { id: true },
      });
      if (!recent) await this.record(tx, { actorId, action: 'module.access' });
    });
  }

  async list(query: JournalQuery): Promise<Page<JournalEntryView>> {
    const where: Prisma.JournalEntryWhereInput = {
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.outcome ? { outcome: query.outcome } : {}),
      createdAt: {
        ...(query.from ? { gte: startOfDay(query.from) } : {}),
        ...(query.to ? { lt: startOfDay(addDays(query.to, 1)) } : {}),
      },
    };
    const [entries, total] = await Promise.all([
      this.prisma.journalEntry.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(query.page),
      }),
      this.prisma.journalEntry.count({ where }),
    ]);
    const people = await this.directory.resolve(entries.map((entry) => entry.actorId));
    return toPage(
      entries.map((entry) => ({
        id: entry.id,
        createdAt: entry.createdAt.toISOString(),
        actor: people.ref(entry.actorId),
        action: entry.action,
        object: entry.object,
        outcome: entry.outcome,
        detail: entry.detail,
      })),
      total,
      query.page,
    );
  }
}
