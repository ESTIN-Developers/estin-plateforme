import { Body, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { pageRule, type Page } from '../common/pagination.js';
import {
  BodyPipe,
  IdPipe,
  QueryPipe,
  rules,
  validateBody,
  type Rules,
} from '../common/validation.js';
import { COMPONENT_RULES } from '../components/components.controller.js';
import { EQUIPMENT_RULES } from '../equipment/equipment.controller.js';
import type { RequestStatus } from '../generated/prisma/enums.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import { REQUEST_STATUSES } from './request-rules.js';
import {
  RequestsService,
  type IntegrationInput,
  type RequestInput,
  type RequestView,
} from './requests.service.js';

export const REQUEST_RULES: Rules<RequestInput> = {
  type: rules.oneOf(['new_equipment', 'restocking', 'other'], 'Choisissez un type.'),
  designation: rules.text(150),
  quantity: rules.integer(1),
  justification: rules.text(2000, { multiline: true }),
};

interface ListQuery {
  status?: RequestStatus | undefined;
  page?: number | undefined;
}
export const REQUEST_QUERY: Rules<ListQuery> = {
  status: rules.optional(rules.oneOf(REQUEST_STATUSES)),
  page: pageRule,
};

const target = rules.oneOf(['equipment', 'existing_component', 'new_component']);

/** Corps dont les champs dépendent de `target` : mêmes règles que les créations directes. */
export class IntegrationPipe implements PipeTransform<unknown, IntegrationInput> {
  transform(value: unknown): IntegrationInput {
    const chosen = target((value as { target?: unknown } | null)?.target);
    if (chosen.ok && chosen.value === 'equipment') {
      return validateBody({ target: rules.oneOf(['equipment']), ...EQUIPMENT_RULES }, value);
    }
    if (chosen.ok && chosen.value === 'new_component') {
      return validateBody(
        { target: rules.oneOf(['new_component']), ...COMPONENT_RULES, quantity: rules.integer(1) },
        value,
      );
    }
    if (chosen.ok) {
      return validateBody(
        {
          target: rules.oneOf(['existing_component']),
          componentId: rules.uuid('Choisissez un composant.'),
          quantity: rules.integer(1),
        },
        value,
      );
    }
    return validateBody({ target }, { target: undefined }) as never;
  }
}

const reason = rules.text(1000, { multiline: true, required: 'Indiquez le motif du refus.' });

@LabController('materiel/requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Allow('decideRequests')
  @Get()
  all(
    @Query(new QueryPipe(REQUEST_QUERY, ['page'])) { status, page }: ListQuery,
  ): Promise<Page<RequestView>> {
    return this.requests.list({ status }, page);
  }

  @Allow('declareRequests')
  @Get('mine')
  mine(
    @Me() me: CurrentLabMember,
    @Query(new QueryPipe(REQUEST_QUERY, ['page'])) { status, page }: ListQuery,
  ): Promise<Page<RequestView>> {
    return this.requests.list({ requesterId: me.personId, status }, page);
  }

  @Allow('declareRequests', 'request.create')
  @Post()
  create(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe(REQUEST_RULES)) input: RequestInput,
  ): Promise<RequestView> {
    return this.requests.create(me, input);
  }

  @Allow('declareRequests')
  @Get(':id')
  get(@Me() me: CurrentLabMember, @Param('id', IdPipe) id: string): Promise<RequestView> {
    return this.requests.get(me, id);
  }

  @Allow('decideRequests', 'request.approve')
  @HttpCode(200)
  @Post(':id/validation')
  approve(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe({ reason: rules.optional(rules.nullable(reason)) }))
    body: { reason: string | null | undefined },
  ): Promise<RequestView> {
    return this.requests.move(me, id, 'approved', body.reason ?? null);
  }

  @Allow('decideRequests', 'request.refuse')
  @HttpCode(200)
  @Post(':id/refusal')
  refuse(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe({ reason })) body: { reason: string },
  ): Promise<RequestView> {
    return this.requests.move(me, id, 'refused', body.reason);
  }

  @Allow('decideRequests', 'request.start')
  @HttpCode(200)
  @Post(':id/processing')
  start(@Me() me: CurrentLabMember, @Param('id', IdPipe) id: string): Promise<RequestView> {
    return this.requests.move(me, id, 'in_progress');
  }

  @Allow('decideRequests', 'request.deliver')
  @HttpCode(200)
  @Post(':id/delivery')
  deliver(@Me() me: CurrentLabMember, @Param('id', IdPipe) id: string): Promise<RequestView> {
    return this.requests.move(me, id, 'delivered');
  }

  @Allow('decideRequests', 'request.integrate')
  @Post(':id/integration')
  integrate(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new IntegrationPipe()) input: IntegrationInput,
  ): Promise<RequestView> {
    return this.requests.integrate(me, id, input);
  }
}
