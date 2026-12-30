import { Injectable } from '@nestjs/common';
import { MATERIEL_ERRORS, conflict, notFound } from '../common/errors.js';
import { skipTake, toPage, type Page } from '../common/pagination.js';
import { MaterielPrismaService } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type PersonRef } from '../directory/directory.client.js';
import type { Prisma } from '../generated/prisma/client.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';
import { isLead } from '../lab/lab-roles.js';
import { ComponentsService } from './components.service.js';

export interface LoanView {
  id: string;
  component: { id: string; name: string };
  borrower: PersonRef;
  quantity: number;
  remaining: number;
  borrowedAt: string;
  closedAt: string | null;
}

const WITH_COMPONENT = { component: { select: { id: true, name: true } } } as const;
type Row = Prisma.LoanGetPayload<{ include: typeof WITH_COMPONENT }>;

/** Emprunts et retours (US09). Ordre des verrous : emprunt, puis composant, puis alerte. */
@Injectable()
export class LoansService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
    private readonly components: ComponentsService,
    private readonly journal: JournalService,
  ) {}

  /** Emprunts en cours : ceux d'une personne, ou ceux de tout le laboratoire. */
  async open(borrowerId: string | undefined, page?: number): Promise<Page<LoanView>> {
    const where = { closedAt: null, ...(borrowerId ? { borrowerId } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.loan.findMany({
        where,
        include: WITH_COMPONENT,
        orderBy: [{ borrowedAt: 'desc' }, { id: 'desc' }],
        ...skipTake(page),
      }),
      this.prisma.loan.count({ where }),
    ]);
    const people = await this.directory.resolve(rows.map((row) => row.borrowerId));
    return toPage(
      rows.map((row) => toView(row, people.ref(row.borrowerId))),
      total,
      page,
    );
  }

  async borrow(
    actor: CurrentLabMember,
    input: { componentId: string; quantity: number },
  ): Promise<LoanView> {
    const loan = await this.prisma.$transaction(async (tx) => {
      const name = await this.components.take(tx, actor, input.componentId, input.quantity);
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'component.borrow',
        object: name,
        detail: { quantity: input.quantity },
      });
      return tx.loan.create({
        data: { ...input, borrowerId: actor.personId },
        include: WITH_COMPONENT,
      });
    });
    return this.view(loan);
  }

  /** Retour total ou partiel, par l'emprunteur ou par un responsable (décision D4). */
  async giveBack(actor: CurrentLabMember, id: string, quantity: number): Promise<LoanView> {
    const loan = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM materiel.loans WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.loan.findUnique({ where: { id } });
      if (!before || (before.borrowerId !== actor.personId && !isLead(actor.role))) {
        throw notFound("Cet emprunt n'existe pas.");
      }
      const remaining = before.quantity - before.returnedQuantity;
      if (quantity > remaining) {
        throw conflict(
          MATERIEL_ERRORS.RETURN_EXCEEDS_LOAN,
          remaining === 0
            ? 'Cet emprunt est déjà rendu en entier.'
            : `Il reste ${remaining} unité${remaining > 1 ? 's' : ''} à rendre sur cet emprunt.`,
          { remaining },
        );
      }
      const name = await this.components.put(tx, actor, before.componentId, quantity, 'return');
      await tx.loanReturn.create({ data: { loanId: id, quantity, authorId: actor.personId } });
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'component.return',
        object: name,
        detail: { quantity, borrower: before.borrowerId },
      });
      return tx.loan.update({
        where: { id },
        data: {
          returnedQuantity: { increment: quantity },
          closedAt: quantity === remaining ? new Date() : null,
        },
        include: WITH_COMPONENT,
      });
    });
    return this.view(loan);
  }

  private async view(row: Row): Promise<LoanView> {
    const people = await this.directory.resolve([row.borrowerId]);
    return toView(row, people.ref(row.borrowerId));
  }
}

const toView = (row: Row, borrower: PersonRef): LoanView => ({
  id: row.id,
  component: row.component,
  borrower,
  quantity: row.quantity,
  remaining: row.quantity - row.returnedQuantity,
  borrowedAt: row.borrowedAt.toISOString(),
  closedAt: row.closedAt?.toISOString() ?? null,
});
