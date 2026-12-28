import { Controller, Get, Inject, Query, StreamableFile } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { QueryPipe } from '../common/validation.js';
import {
  ACTIVITY_FILTER_RULES,
  ACTIVITY_QUERY_RULES,
  type ActivityFilter,
  type ActivityPage,
  type ActivityQuery,
} from './activity-log.dto.js';
import { ActivityLogService } from './activity-log.service.js';

/**
 * Journal des opérations (tag `activity-log` du contrat), réservé à la scolarité (ancien
 * code:apps/api/src/core/journal/journal.controller.ts, `@Roles('ADMIN')`) : lecture paginée et
 * export CSV, mêmes filtres. Le chemin fixe `export` est la seule sous-route.
 */
@Controller('pfe/activity-log')
export class ActivityLogController {
  constructor(@Inject(ActivityLogService) private readonly activityLog: ActivityLogService) {}

  /** listActivityLog */
  @Roles('administration')
  @Get()
  list(@Query(new QueryPipe(ACTIVITY_QUERY_RULES)) query: ActivityQuery): Promise<ActivityPage> {
    return this.activityLog.list(query);
  }

  /** exportActivityLog : CSV en pièce jointe (`journal_pfe.csv`). */
  @Roles('administration')
  @Get('export')
  async export(
    @Query(new QueryPipe(ACTIVITY_FILTER_RULES)) filter: ActivityFilter,
  ): Promise<StreamableFile> {
    const file = await this.activityLog.exportCsv(filter);
    return new StreamableFile(file.content, {
      type: file.contentType,
      disposition: `attachment; filename="${file.fileName}"`,
      length: file.content.length,
    });
  }
}
