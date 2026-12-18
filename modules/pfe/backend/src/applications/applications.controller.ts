import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import type { AssignmentView } from '../assignments/assignments.dto.js';
import { toActor } from '../common/current-actor.js';
import { BodyPipe, QueryPipe } from '../common/validation.js';
import {
  APPLICATION_INPUT_RULES,
  APPLICATION_REJECTION_RULES,
  RECEIVED_QUERY_RULES,
  applicationIdPipe,
  type ApplicationInput,
  type ApplicationRejectionInput,
  type ApplicationView,
  type ReceivedQuery,
} from './applications.dto.js';
import { ApplicationsService } from './applications.service.js';

/**
 * Candidatures des étudiants (tag `applications` du contrat).
 * Les chemins fixes (`mine`, `received`) sont déclarés avant les chemins `:applicationId`.
 * Enseignant : rôles `teacher` et `department-head` (un chef de département est aussi enseignant).
 */
@Controller('pfe/applications')
export class ApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly applications: ApplicationsService) {}

  /** createApplication */
  @Roles('student')
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new BodyPipe(APPLICATION_INPUT_RULES)) input: ApplicationInput,
  ): Promise<ApplicationView> {
    return this.applications.create(toActor(user), input);
  }

  /** listMyApplications */
  @Roles('student')
  @Get('mine')
  listMine(@CurrentUser() user: AuthenticatedUser): Promise<{ data: ApplicationView[] }> {
    return this.applications.listMine(toActor(user));
  }

  /** listReceivedApplications */
  @Roles('teacher', 'department-head')
  @Get('received')
  listReceived(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new QueryPipe(RECEIVED_QUERY_RULES)) query: ReceivedQuery,
  ): Promise<{ data: ApplicationView[] }> {
    return this.applications.listReceived(toActor(user), query);
  }

  /** withdrawApplication */
  @Roles('student')
  @Post(':applicationId/withdrawal')
  @HttpCode(200)
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', applicationIdPipe()) id: number,
  ): Promise<ApplicationView> {
    return this.applications.withdraw(toActor(user), id);
  }

  /** acceptApplication */
  @Roles('teacher', 'department-head')
  @Post(':applicationId/acceptance')
  @HttpCode(200)
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', applicationIdPipe()) id: number,
  ): Promise<AssignmentView> {
    return this.applications.accept(toActor(user), id);
  }

  /** rejectApplication */
  @Roles('teacher', 'department-head')
  @Post(':applicationId/rejection')
  @HttpCode(204)
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('applicationId', applicationIdPipe()) id: number,
    @Body(new BodyPipe(APPLICATION_REJECTION_RULES)) input: ApplicationRejectionInput,
  ): Promise<void> {
    await this.applications.reject(toActor(user), id, input);
  }
}
