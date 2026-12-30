import { Module } from '@nestjs/common';
import { ApplicationsController } from './applications/applications.controller.js';
import { ApplicationsService } from './applications/applications.service.js';
import { AssignmentsController } from './assignments/assignments.controller.js';
import { AssignmentsService } from './assignments/assignments.service.js';
import { AuditService } from './audit/audit.service.js';
import { DashboardsController } from './dashboards/dashboards.controller.js';
import { DashboardsService } from './dashboards/dashboards.service.js';
import { PrismaService } from './database/prisma.service.js';
import { DefenseReportsController, DefensesController } from './defenses/defenses.controller.js';
import { DefensesService } from './defenses/defenses.service.js';
import { DossiersController } from './dossiers/dossiers.controller.js';
import { DossiersService } from './dossiers/dossiers.service.js';
import { ExportsController } from './follow-up/exports.controller.js';
import { ExportsService } from './follow-up/exports.service.js';
import { FollowUpController } from './follow-up/follow-up.controller.js';
import { FollowUpService } from './follow-up/follow-up.service.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import { NotificationsService } from './notifications/notifications.service.js';
import { PfeIrisController } from './pfe-iris.controller.js';
import { PlanningController } from './planning/planning.controller.js';
import { PlanningService } from './planning/planning.service.js';
import { HttpReferenceDataClient, ReferenceDataClient } from './reference/reference-data.client.js';
import { StorageService } from './storage/storage.service.js';
import { SubjectsController } from './subjects/subjects.controller.js';
import { SubjectsService } from './subjects/subjects.service.js';

/** Module NestJS importé par l'application hôte (`platform/shell/api/src/modules.ts`). */
@Module({
  controllers: [
    PfeIrisController,
    SubjectsController,
    ApplicationsController,
    AssignmentsController,
    DossiersController,
    PlanningController,
    DefensesController,
    DefenseReportsController,
    FollowUpController,
    ExportsController,
    DashboardsController,
    NotificationsController,
  ],
  providers: [
    PrismaService,
    StorageService,
    AuditService,
    NotificationsService,
    SubjectsService,
    ApplicationsService,
    AssignmentsService,
    DossiersService,
    PlanningService,
    DefensesService,
    FollowUpService,
    ExportsService,
    DashboardsService,
    { provide: ReferenceDataClient, useClass: HttpReferenceDataClient },
  ],
  exports: [PrismaService, StorageService, AuditService, NotificationsService, ReferenceDataClient],
})
export class PfeIrisModule {}
