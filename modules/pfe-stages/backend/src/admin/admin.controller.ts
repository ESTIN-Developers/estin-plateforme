import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { AssignmentSummaryService, SUMMARY_FILTERS } from './assignment-summary.service.js';
import { AUDIT_FILTERS, AuditLogService } from './audit-log.service.js';
import { textParams } from './filters.js';
import { IndicatorsService } from './indicators.service.js';
import { RemindersService } from './reminders.service.js';
import { SubjectWatchService } from './subject-watch.service.js';

/** Suivi par la scolarité : tableau de bord, sujets à surveiller, récapitulatif, journal, relances. */
@Roles('administration')
@Controller('pfe-stages')
export class AdminController {
  constructor(
    private readonly indicatorsService: IndicatorsService,
    private readonly subjects: SubjectWatchService,
    private readonly summary: AssignmentSummaryService,
    private readonly audit: AuditLogService,
    private readonly reminders: RemindersService,
  ) {}

  @Get('indicators')
  indicators(@Query() query: Record<string, unknown>) {
    return this.indicatorsService.read(textParams(query, ['specialty']));
  }

  @Get('subject-watch')
  async subjectWatch(@Query() query: Record<string, unknown>) {
    return { items: await this.subjects.list(textParams(query, ['problem', 'specialty'])) };
  }

  @Get('assignment-summary')
  async assignmentSummary(
    @CurrentCaller() caller: Caller,
    @Query() query: Record<string, unknown>,
  ) {
    return { items: await this.summary.list(caller, textParams(query, SUMMARY_FILTERS)) };
  }

  @Get('audit-events')
  auditEvents(@Query() query: Record<string, unknown>) {
    return this.audit.page(textParams(query, AUDIT_FILTERS));
  }

  @Post('reminders')
  @HttpCode(200)
  sendReminders(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.reminders.send(caller, body);
  }
}
