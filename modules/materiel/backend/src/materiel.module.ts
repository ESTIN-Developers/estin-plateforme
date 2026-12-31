import { Module, RequestMethod, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { AccessLogMiddleware } from './access-log.middleware.js';
import { ComponentsController } from './components/components.controller.js';
import { ComponentsService } from './components/components.service.js';
import { LoansController } from './components/loans.controller.js';
import { LoansService } from './components/loans.service.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { MaterielPrismaService } from './database/materiel-prisma.service.js';
import { CallerTokenMiddleware } from './directory/caller-token.js';
import { DirectoryClient } from './directory/directory.client.js';
import { EquipmentController } from './equipment/equipment.controller.js';
import { EquipmentService } from './equipment/equipment.service.js';
import { JournalController } from './journal/journal.controller.js';
import { JournalService } from './journal/journal.service.js';
import { LabRoleGuard } from './lab/lab-role.guard.js';
import { RefusalInterceptor } from './lab/refusal.interceptor.js';
import { AnomaliesService } from './maintenance/anomalies.service.js';
import {
  AnomaliesController,
  InterventionsController,
  MaintenancePlansController,
} from './maintenance/maintenance.controller.js';
import { MaintenanceService } from './maintenance/maintenance.service.js';
import { ReminderScheduler } from './maintenance/reminder.scheduler.js';
import { HealthController, MeController } from './materiel.controller.js';
import { MembersController } from './members/members.controller.js';
import { MembersService } from './members/members.service.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import { DatabaseNotifier, Notifier } from './notifications/notifier.js';
import { ReferenceValuesController } from './reference-values/reference-values.controller.js';
import { ReferenceValuesService } from './reference-values/reference-values.service.js';
import { RequestsController } from './requests/requests.controller.js';
import { RequestsService } from './requests/requests.service.js';

/** Module du laboratoire LITAN, importé par l'application hôte (platform/shell/api/src/modules.ts). */
@Module({
  controllers: [
    HealthController,
    MeController,
    MembersController,
    ReferenceValuesController,
    EquipmentController,
    ComponentsController,
    LoansController,
    RequestsController,
    AnomaliesController,
    InterventionsController,
    MaintenancePlansController,
    DashboardController,
    NotificationsController,
    JournalController,
  ],
  providers: [
    MaterielPrismaService,
    DirectoryClient,
    JournalService,
    LabRoleGuard,
    RefusalInterceptor,
    { provide: Notifier, useClass: DatabaseNotifier },
    MembersService,
    ReferenceValuesService,
    EquipmentService,
    ComponentsService,
    LoansService,
    RequestsService,
    AnomaliesService,
    MaintenanceService,
    ReminderScheduler,
  ],
})
export class MaterielModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(AccessLogMiddleware, CallerTokenMiddleware)
      .forRoutes({ path: 'materiel/{*rest}', method: RequestMethod.ALL });
  }
}
