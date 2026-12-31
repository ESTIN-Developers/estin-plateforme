import { Body, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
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
import type { AnomalyStatus } from '../generated/prisma/enums.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import { AnomaliesService, type AnomalyView } from './anomalies.service.js';
import {
  MaintenanceService,
  type InterventionInput,
  type InterventionView,
  type PlanInput,
  type PlanPatch,
  type PlanView,
} from './maintenance.service.js';

interface AnomalyQuery {
  status?: AnomalyStatus | undefined;
  page?: number | undefined;
}
export const ANOMALY_QUERY: Rules<AnomalyQuery> = {
  status: rules.optional(rules.oneOf(['reported', 'in_progress', 'resolved'])),
  page: pageRule,
};

interface InterventionQuery {
  equipmentId?: string | undefined;
  anomalyId?: string | undefined;
  page?: number | undefined;
}
export const INTERVENTION_QUERY: Rules<InterventionQuery> = {
  equipmentId: rules.optional(rules.uuid()),
  anomalyId: rules.optional(rules.uuid()),
  page: pageRule,
};

export const INTERVENTION_RULES: Rules<InterventionInput> = {
  equipmentId: rules.uuid('Choisissez un équipement.'),
  anomalyId: rules.optional(rules.nullable(rules.uuid())),
  type: rules.oneOf(['diagnosis', 'repair', 'preventive', 'other'], 'Choisissez un type.'),
  performedOn: rules.pastDay(today),
  description: rules.text(2000, { multiline: true }),
  technicianId: rules.optional(rules.nullable(rules.personId)),
  provider: rules.optional(rules.nullable(rules.text(150))),
  equipmentState: rules.optional(
    rules.nullable(rules.oneOf(['broken', 'under_maintenance', 'operational'])),
  ),
};

const MAX_DAYS = 3650;
export const PLAN_RULES: Rules<PlanInput> = {
  equipmentId: rules.uuid('Choisissez un équipement.'),
  title: rules.text(150),
  plannedOn: rules.day,
  periodDays: rules.integer(1, MAX_DAYS),
  reminderDays: rules.optional(rules.integer(0, 365)),
};
export const PLAN_PATCH: Rules<PlanPatch> = {
  title: rules.optional(PLAN_RULES.title),
  plannedOn: rules.optional(PLAN_RULES.plannedOn),
  periodDays: rules.optional(PLAN_RULES.periodDays),
  reminderDays: PLAN_RULES.reminderDays,
  active: rules.optional(rules.boolean),
};

const description = rules.text(2000, { multiline: true });

@LabController('materiel/anomalies')
export class AnomaliesController {
  constructor(private readonly anomalies: AnomaliesService) {}

  @Allow('manageMaintenance')
  @Get()
  all(
    @Query(new QueryPipe(ANOMALY_QUERY, ['page'])) { status, page }: AnomalyQuery,
  ): Promise<Page<AnomalyView>> {
    return this.anomalies.list({ status }, page);
  }

  @Allow('reportAnomalies')
  @Get('mine')
  mine(
    @Me() me: CurrentLabMember,
    @Query(new QueryPipe(ANOMALY_QUERY, ['page'])) { status, page }: AnomalyQuery,
  ): Promise<Page<AnomalyView>> {
    return this.anomalies.list({ reporterId: me.personId, status }, page);
  }

  @Allow('reportAnomalies', 'anomaly.report')
  @Post()
  report(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe({ equipmentId: rules.uuid('Choisissez un équipement.'), description }))
    input: { equipmentId: string; description: string },
  ): Promise<AnomalyView> {
    return this.anomalies.report(me, input);
  }

  @Allow('reportAnomalies')
  @Get(':id')
  get(@Me() me: CurrentLabMember, @Param('id', IdPipe) id: string): Promise<AnomalyView> {
    return this.anomalies.get(me, id);
  }

  @Allow('manageMaintenance', 'anomaly.handle')
  @HttpCode(200)
  @Post(':id/handling')
  handle(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(
      new BodyPipe({ state: rules.oneOf(['broken', 'under_maintenance'], 'Choisissez un état.') }),
    )
    { state }: { state: 'broken' | 'under_maintenance' },
  ): Promise<AnomalyView> {
    return this.anomalies.handle(me, id, state);
  }

  @Allow('manageMaintenance', 'anomaly.resolve')
  @HttpCode(200)
  @Post(':id/resolution')
  resolve(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe({ resolution: description })) { resolution }: { resolution: string },
  ): Promise<AnomalyView> {
    return this.anomalies.resolve(me, id, resolution);
  }
}

@LabController('materiel/interventions')
export class InterventionsController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Allow('manageMaintenance')
  @Get()
  list(
    @Query(new QueryPipe(INTERVENTION_QUERY, ['page'])) { page, ...filter }: InterventionQuery,
  ): Promise<Page<InterventionView>> {
    return this.maintenance.interventions(filter, page);
  }

  @Allow('manageMaintenance', 'intervention.create')
  @Post()
  create(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe(INTERVENTION_RULES)) input: InterventionInput,
  ): Promise<{ id: string }> {
    return this.maintenance.intervene(me, input);
  }
}

@LabController('materiel/maintenance-plans')
export class MaintenancePlansController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Allow('manageMaintenance')
  @Get()
  list(
    @Query(new QueryPipe<{ page?: number | undefined }>({ page: pageRule }, ['page']))
    { page }: { page?: number | undefined },
  ): Promise<Page<PlanView>> {
    return this.maintenance.plans(page);
  }

  @Allow('manageMaintenance', 'maintenance.create')
  @Post()
  create(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe(PLAN_RULES)) input: PlanInput,
  ): Promise<PlanView> {
    return this.maintenance.createPlan(me, input);
  }

  @Allow('manageMaintenance', 'maintenance.update')
  @Patch(':id')
  update(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe(PLAN_PATCH)) patch: PlanPatch,
  ): Promise<PlanView> {
    if (Object.keys(patch).length === 0) {
      throw fieldError('title', 'Indiquez au moins un champ à modifier.', 'REQUIRED');
    }
    return this.maintenance.updatePlan(me, id, patch);
  }

  @Allow('manageMaintenance', 'maintenance.complete')
  @HttpCode(200)
  @Post(':id/completion')
  complete(
    @Me() me: CurrentLabMember,
    @Param('id', IdPipe) id: string,
    @Body(new BodyPipe({ plannedOn: rules.day, completedOn: rules.pastDay(today) }))
    input: { plannedOn: string; completedOn: string },
  ): Promise<PlanView> {
    return this.maintenance.complete(me, id, input);
  }
}
