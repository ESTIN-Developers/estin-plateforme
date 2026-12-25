import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { AssignmentsModule } from './assignments/assignments.module.js';
import { DefenseReportsModule } from './defense-reports/defense-reports.module.js';
import { DefensesModule } from './defenses/defenses.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { InternshipsModule } from './internships/internships.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { SubjectsModule } from './subjects/subjects.module.js';
import { HealthController } from './health.controller.js';
import { SharedModule } from './shared/shared.module.js';

/** Module NestJS importé par l'application hôte (platform/shell/api/src/modules.ts). */
@Module({
  controllers: [HealthController],
  imports: [
    SharedModule,
    SubjectsModule,
    NotificationsModule,
    ApplicationsModule,
    AssignmentsModule,
    DocumentsModule,
    DefensesModule,
    DefenseReportsModule,
    InternshipsModule,
    AdminModule,
  ],
})
export class PfeStagesModule {}
