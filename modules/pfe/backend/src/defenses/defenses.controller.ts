import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { CANCELLATION_RULES, type CancellationInput } from '../assignments/assignments.dto.js';
import { toActor } from '../common/current-actor.js';
import { BodyPipe, QueryPipe } from '../common/validation.js';
import { UPLOAD_OPTIONS, type UploadedPdf } from '../projects/projects.dto.js';
import {
  PLANNING_QUERY_RULES,
  RESCHEDULE_RULES,
  ReportBodyPipe,
  SCHEDULE_RULES,
  VERIFICATION_QUERY_RULES,
  defenseRefPipe,
  type AvailabilityView,
  type DayPlanningView,
  type DefenseDetailView,
  type DefenseScheduleInput,
  type PlanningQuery,
  type ReportInput,
  type ScheduleInput,
  type VerificationQuery,
  type VerificationView,
} from './defenses.dto.js';
import { DefensesService } from './defenses.service.js';

/**
 * Programmation et suivi des soutenances (tag `defenses` du contrat). Les chemins fixes
 * (`availability`, `verification`) sont déclarés avant les chemins `:ref`. Les soutenances d'un juré
 * (`juries/mine`) sont dans JuriesController.
 */
@Controller('pfe/defenses')
export class DefensesController {
  constructor(@Inject(DefensesService) private readonly defenses: DefensesService) {}

  /** listDefenses */
  @Roles('administration')
  @Get()
  planning(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new QueryPipe(PLANNING_QUERY_RULES)) query: PlanningQuery,
  ): Promise<DayPlanningView> {
    return this.defenses.planning(toActor(user), query.date);
  }

  /** scheduleDefense */
  @Roles('administration')
  @Post()
  @HttpCode(201)
  schedule(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new BodyPipe(SCHEDULE_RULES)) input: ScheduleInput,
  ): Promise<DefenseDetailView> {
    return this.defenses.schedule(toActor(user), input);
  }

  /** getDefenseAvailability */
  @Roles('administration')
  @Get('availability')
  availability(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new QueryPipe(PLANNING_QUERY_RULES)) query: PlanningQuery,
  ): Promise<AvailabilityView> {
    return this.defenses.availability(toActor(user), query.date);
  }

  /** verifyDefenseSchedule : rien n'est enregistré. */
  @Roles('administration')
  @Post('verification')
  @HttpCode(200)
  verify(
    @Body(new BodyPipe(SCHEDULE_RULES)) input: ScheduleInput,
    @Query(new QueryPipe(VERIFICATION_QUERY_RULES)) query: VerificationQuery,
  ): Promise<VerificationView> {
    return this.defenses.verify(input, query.excludeRef);
  }

  /** getDefense */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':ref')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', defenseRefPipe()) ref: string,
  ): Promise<DefenseDetailView> {
    return this.defenses.get(toActor(user), ref);
  }

  /** rescheduleDefense */
  @Roles('administration')
  @Patch(':ref')
  reschedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', defenseRefPipe()) ref: string,
    @Body(new BodyPipe(RESCHEDULE_RULES)) input: DefenseScheduleInput,
  ): Promise<DefenseDetailView> {
    return this.defenses.reschedule(toActor(user), ref, input);
  }

  /** cancelDefense */
  @Roles('administration')
  @Post(':ref/cancellation')
  @HttpCode(204)
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', defenseRefPipe()) ref: string,
    @Body(new BodyPipe(CANCELLATION_RULES)) input: CancellationInput,
  ): Promise<void> {
    await this.defenses.cancel(toActor(user), ref, input);
  }

  /**
   * uploadDefenseReport : multipart (`decision`, `grade`, fichier `file`). Le guard (rôles) passe
   * avant la lecture du corps ; multer lit le fichier en mémoire (mêmes limites que les pièces).
   */
  @Roles('teacher', 'department-head', 'administration')
  @Post(':ref/report')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
  fileReport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', defenseRefPipe()) ref: string,
    @Body(new ReportBodyPipe()) input: ReportInput,
    @UploadedFile() file: UploadedPdf | undefined,
  ): Promise<DefenseDetailView> {
    return this.defenses.fileReport(toActor(user), ref, input, file?.buffer);
  }

  /** archiveDefense */
  @Roles('administration')
  @Post(':ref/archive')
  @HttpCode(200)
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', defenseRefPipe()) ref: string,
  ): Promise<DefenseDetailView> {
    return this.defenses.archive(toActor(user), ref);
  }
}
