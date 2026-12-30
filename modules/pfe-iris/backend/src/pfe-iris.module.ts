import { Module } from '@nestjs/common';
import { ApplicationsController } from './applications/applications.controller.js';
import { ApplicationsService } from './applications/applications.service.js';
import { AssignmentsController } from './assignments/assignments.controller.js';
import { AssignmentsService } from './assignments/assignments.service.js';
import { AuditService } from './audit/audit.service.js';
import { PrismaService } from './database/prisma.service.js';
import { DefenseReportsController, DefensesController } from './defenses/defenses.controller.js';
import { DefensesService } from './defenses/defenses.service.js';
import { DossiersController } from './dossiers/dossiers.controller.js';
import { DossiersService } from './dossiers/dossiers.service.js';
import { FollowUpController } from './follow-up/follow-up.controller.js';
import { FollowUpService } from './follow-up/follow-up.service.js';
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
  ],
  providers: [
    PrismaService,
    StorageService,
    AuditService,
    SubjectsService,
    ApplicationsService,
    AssignmentsService,
    DossiersService,
    PlanningService,
    DefensesService,
    FollowUpService,
    { provide: ReferenceDataClient, useClass: HttpReferenceDataClient },
  ],
  exports: [PrismaService, StorageService, AuditService, ReferenceDataClient],
})
export class PfeIrisModule {}
