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
import type { PersonRef } from '../directory/directory.client.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import { EQUIPMENT_STATES } from './equipment-rules.js';
import {
  EquipmentService,
  type EquipmentInput,
  type EquipmentPatch,
  type EquipmentQuery,
  type EquipmentView,
  type MovementView,
} from './equipment.service.js';

export const EQUIPMENT_RULES: Rules<EquipmentInput> = {
  designation: rules.text(150),
  reference: rules.text(50),
  categoryId: rules.uuid('Choisissez une catégorie.'),
  locationId: rules.uuid('Choisissez une localisation.'),
  state: rules.oneOf(EQUIPMENT_STATES, 'Choisissez un état.'),
  supplier: rules.optional(rules.nullable(rules.text(150))),
  acquiredOn: rules.optional(rules.nullable(rules.pastDay(today))),
  currentUserId: rules.optional(rules.nullable(rules.personId)),
};

export const EQUIPMENT_PATCH: Rules<EquipmentPatch> = {
  ...EQUIPMENT_RULES,
  designation: rules.optional(EQUIPMENT_RULES.designation),
  reference: rules.optional(EQUIPMENT_RULES.reference),
  categoryId: rules.optional(EQUIPMENT_RULES.categoryId),
  locationId: rules.optional(EQUIPMENT_RULES.locationId),
  state: rules.optional(EQUIPMENT_RULES.state),
};

export const EQUIPMENT_QUERY: Rules<EquipmentQuery> = {
  q: rules.optional(rules.text(100)),
  categoryId: rules.optional(rules.uuid()),
  locationId: rules.optional(rules.uuid()),
  state: rules.optional(rules.oneOf(EQUIPMENT_STATES)),
  supplier: rules.optional(rules.text(150)),
  currentUserId: rules.optional(rules.personId),
  page: pageRule,
};

@LabController('materiel/equipment')
export class EquipmentController {
  constructor(private readonly equipment: EquipmentService) {}

  @Allow('viewEquipment')
  @Get()
  list(
    @Query(new QueryPipe(EQUIPMENT_QUERY, ['page'])) query: EquipmentQuery,
  ): Promise<Page<EquipmentView>> {
    return this.equipment.list(query);
  }

  @Allow('viewEquipment')
  @Get('filter-options')
  filterOptions(): Promise<{ suppliers: string[]; users: PersonRef[] }> {
    return this.equipment.filterOptions();
  }

  @Allow('manageEquipment', 'equipment.create')
  @Post()
  create(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe(EQUIPMENT_RULES)) input: EquipmentInput,
  ): Promise<EquipmentView> {
    return this.equipment.create(me, input);
  }

  @Allow('viewEquipment')
  @Get(':id')
  get(@Param('id', IdPipe) id: string): Promise<EquipmentView> {
    return this.equipment.get(id);
  }

  @Allow('manageEquipment', 'equipment.update')
  @Patch(':id')
  update(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe(EQUIPMENT_PATCH)) patch: EquipmentPatch,
  ): Promise<EquipmentView> {
    if (Object.keys(patch).length === 0) {
      throw fieldError('designation', 'Indiquez au moins un champ à modifier.', 'REQUIRED');
    }
    return this.equipment.update(me, id, patch);
  }

  @Allow('manageEquipment')
  @Get(':id/label')
  label(
    @Param('id', IdPipe) id: string,
  ): Promise<{ reference: string; designation: string; url: string }> {
    return this.equipment.label(id);
  }

  @Allow('viewEquipmentHistory')
  @Get(':id/movements')
  movements(
    @Param('id', IdPipe) id: string,
    @Query(new QueryPipe<{ page?: number | undefined }>({ page: pageRule }, ['page']))
    { page }: { page?: number | undefined },
  ): Promise<Page<MovementView>> {
    return this.equipment.movements(id, page);
  }
}
