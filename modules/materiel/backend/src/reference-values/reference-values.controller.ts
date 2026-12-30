import { Body, Get, Post, Query } from '@nestjs/common';
import { BodyPipe, QueryPipe, rules } from '../common/validation.js';
import type { ReferenceKind } from '../generated/prisma/enums.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import { ReferenceValuesService, type ReferenceValueView } from './reference-values.service.js';

const kind = rules.oneOf(['category', 'location', 'component_type', 'storage']);

@LabController('materiel/reference-values')
export class ReferenceValuesController {
  constructor(private readonly values: ReferenceValuesService) {}

  @Allow('member')
  @Get()
  list(
    @Query(new QueryPipe<{ kind?: ReferenceKind | undefined }>({ kind: rules.optional(kind) }))
    query: {
      kind?: ReferenceKind | undefined;
    },
  ): Promise<ReferenceValueView[]> {
    return this.values.list(query.kind);
  }

  @Allow('manageEquipment', 'reference.create')
  @Post()
  create(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe({ kind, label: rules.text(80) }))
    input: { kind: ReferenceKind; label: string },
  ): Promise<ReferenceValueView> {
    return this.values.create(me, input);
  }
}
