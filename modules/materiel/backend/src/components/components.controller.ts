import { Body, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { today } from '../common/dates.js';
import { pageRule, type Page } from '../common/pagination.js';
import {
  BodyPipe,
  IdPipe,
  QueryPipe,
  fieldError,
  rules,
  type Rules,
} from '../common/validation.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import {
  ComponentsService,
  type ComponentInput,
  type ComponentPatch,
  type ComponentQuery,
  type ComponentView,
  type StockMovementView,
} from './components.service.js';

export const COMPONENT_RULES: Rules<ComponentInput> = {
  name: rules.text(150),
  typeId: rules.uuid('Choisissez un type.'),
  storageId: rules.uuid('Choisissez un emplacement.'),
  quantity: rules.integer(0),
  threshold: rules.integer(0),
  enteredOn: rules.optional(rules.pastDay(today)),
};

export const COMPONENT_PATCH: Rules<ComponentPatch> = {
  name: rules.optional(COMPONENT_RULES.name),
  typeId: rules.optional(COMPONENT_RULES.typeId),
  storageId: rules.optional(COMPONENT_RULES.storageId),
  quantity: rules.optional(COMPONENT_RULES.quantity),
  threshold: rules.optional(COMPONENT_RULES.threshold),
  enteredOn: COMPONENT_RULES.enteredOn,
};

export const COMPONENT_QUERY: Rules<ComponentQuery> = {
  q: rules.optional(rules.text(100)),
  typeId: rules.optional(rules.uuid()),
  storageId: rules.optional(rules.uuid()),
  low: rules.optional(rules.boolean),
  page: pageRule,
};

@LabController('materiel/components')
export class ComponentsController {
  constructor(private readonly components: ComponentsService) {}

  @Allow('viewComponents')
  @Get()
  list(
    @Query(new QueryPipe(COMPONENT_QUERY, ['page'], ['low'])) query: ComponentQuery,
  ): Promise<Page<ComponentView>> {
    return this.components.list(query);
  }

  @Allow('manageComponents', 'component.create')
  @Post()
  create(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe(COMPONENT_RULES)) input: ComponentInput,
  ): Promise<ComponentView> {
    return this.components.create(me, input);
  }

  @Allow('viewComponents')
  @Get(':id')
  get(@Param('id', IdPipe) id: string): Promise<ComponentView> {
    return this.components.get(id);
  }

  @Allow('manageComponents', 'component.update')
  @Patch(':id')
  update(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe(COMPONENT_PATCH)) patch: ComponentPatch,
  ): Promise<ComponentView> {
    if (Object.keys(patch).length === 0) {
      throw fieldError('name', 'Indiquez au moins un champ à modifier.', 'REQUIRED');
    }
    return this.components.update(me, id, patch);
  }

  @Allow('manageComponents')
  @Get(':id/stock-movements')
  movements(
    @Param('id', IdPipe) id: string,
    @Query(new QueryPipe<{ page?: number | undefined }>({ page: pageRule }, ['page']))
    { page }: { page?: number | undefined },
  ): Promise<Page<StockMovementView>> {
    return this.components.movements(id, page);
  }
}
