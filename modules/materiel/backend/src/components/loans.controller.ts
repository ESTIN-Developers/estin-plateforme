import { Body, Get, Param, Post, Query } from '@nestjs/common';
import { pageRule, type Page } from '../common/pagination.js';
import { BodyPipe, IdPipe, QueryPipe, rules, type Rules } from '../common/validation.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import { LoansService, type LoanView } from './loans.service.js';

export const PAGE_QUERY: Rules<{ page?: number | undefined }> = { page: pageRule };

@LabController('materiel/loans')
export class LoansController {
  constructor(private readonly loans: LoansService) {}

  @Allow('borrowComponents')
  @Get('mine')
  mine(
    @Me() me: CurrentLabMember,
    @Query(new QueryPipe(PAGE_QUERY, ['page'])) { page }: { page?: number | undefined },
  ): Promise<Page<LoanView>> {
    return this.loans.open(me.personId, page);
  }

  @Allow('manageComponents')
  @Get()
  all(
    @Query(new QueryPipe(PAGE_QUERY, ['page'])) { page }: { page?: number | undefined },
  ): Promise<Page<LoanView>> {
    return this.loans.open(undefined, page);
  }

  @Allow('borrowComponents', 'component.borrow')
  @Post()
  borrow(
    @Me() me: CurrentLabMember,
    @Body(
      new BodyPipe({
        componentId: rules.uuid('Choisissez un composant.'),
        quantity: rules.integer(1),
      }),
    )
    input: { componentId: string; quantity: number },
  ): Promise<LoanView> {
    return this.loans.borrow(me, input);
  }

  @Allow('borrowComponents', 'component.return')
  @Post(':id/returns')
  giveBack(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe({ quantity: rules.integer(1) })) { quantity }: { quantity: number },
  ): Promise<LoanView> {
    return this.loans.giveBack(me, id, quantity);
  }
}
