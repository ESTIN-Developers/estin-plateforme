import { Module, RequestMethod, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { ActivityLogController } from './activity-log/activity-log.controller.js';
import { ActivityLogService } from './activity-log/activity-log.service.js';
import { ApplicationsController } from './applications/applications.controller.js';
import { ApplicationsService } from './applications/applications.service.js';
import { AssignmentsController } from './assignments/assignments.controller.js';
import { AssignmentsService } from './assignments/assignments.service.js';
import { CampaignsController } from './campaigns/campaigns.controller.js';
import { CampaignsService } from './campaigns/campaigns.service.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { PfePrismaService } from './database/pfe-prisma.service.js';
import { DefensesController } from './defenses/defenses.controller.js';
import { DefensesService } from './defenses/defenses.service.js';
import { JuriesController } from './juries/juries.controller.js';
import { JuriesService } from './juries/juries.service.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import { NotificationsService } from './notifications/notifications.service.js';
import { PfeController } from './pfe.controller.js';
import { CallerTokenMiddleware } from './referentiel/caller-token.js';
import { DocumentsController } from './projects/documents.controller.js';
import { ProjectsController } from './projects/projects.controller.js';
import { ProjectsService } from './projects/projects.service.js';
import { ReferentielClient } from './referentiel/referentiel.client.js';
import { RoomsAvailabilityController } from './rooms-availability/rooms-availability.controller.js';
import { RoomsAvailabilityService } from './rooms-availability/rooms-availability.service.js';
import { StorageService } from './storage/storage.service.js';
import { SubjectsController } from './subjects/subjects.controller.js';
import { SubjectsService } from './subjects/subjects.service.js';

/** Module NestJS du PFE, assemblé par l'application autonome (src/app/pfe-app.module.ts). */
@Module({
  controllers: [
    PfeController,
    CampaignsController,
    SubjectsController,
    ApplicationsController,
    AssignmentsController,
    ProjectsController,
    DocumentsController,
    DefensesController,
    JuriesController,
    RoomsAvailabilityController,
    DashboardController,
    ActivityLogController,
    NotificationsController,
  ],
  providers: [
    PfePrismaService,
    ReferentielClient,
    ActivityLogService,
    NotificationsService,
    RoomsAvailabilityService,
    CampaignsService,
    SubjectsService,
    ApplicationsService,
    AssignmentsService,
    StorageService,
    ProjectsService,
    JuriesService,
    DefensesService,
    DashboardService,
  ],
  exports: [PfePrismaService, ReferentielClient],
})
export class PfeModule implements NestModule {
  /** Jeton de l'appelant relayé au référentiel (P2), sur toutes les routes /api/v1/pfe/…. */
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CallerTokenMiddleware)
      .forRoutes({ path: 'pfe/{*rest}', method: RequestMethod.ALL });
  }
}
