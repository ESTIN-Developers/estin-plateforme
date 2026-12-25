import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module.js';
import { AdminController } from './admin.controller.js';
import { ArchivesController } from './archives.controller.js';
import { ArchivesService } from './archives.service.js';
import { AssignmentSummaryService } from './assignment-summary.service.js';
import { AuditLogService } from './audit-log.service.js';
import { IndicatorsService } from './indicators.service.js';
import { RemindersService } from './reminders.service.js';
import { SubjectWatchService } from './subject-watch.service.js';

@Module({
  imports: [StorageModule],
  controllers: [AdminController, ArchivesController],
  providers: [
    IndicatorsService,
    SubjectWatchService,
    AssignmentSummaryService,
    AuditLogService,
    RemindersService,
    ArchivesService,
  ],
})
export class AdminModule {}
