import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import { BodyPipe, QueryPipe } from '../common/validation.js';
import {
  ASSIGNMENT_QUERY_RULES,
  CANCELLATION_RULES,
  EXPORT_QUERY_RULES,
  assignmentIdPipe,
  type AssignmentCheckView,
  type AssignmentPage,
  type AssignmentQuery,
  type CancellationInput,
  type ExportQuery,
} from './assignments.dto.js';
import { AssignmentsService } from './assignments.service.js';

/**
 * Affectations des étudiants aux sujets (tag `assignments` du contrat), pour la scolarité.
 * Les chemins fixes (`checks`, `export`) sont déclarés avant les chemins `:assignmentId`.
 * L'acceptation d'une candidature (qui crée l'affectation) est dans ApplicationsController.
 */
@Controller('pfe/assignments')
export class AssignmentsController {
  constructor(@Inject(AssignmentsService) private readonly assignments: AssignmentsService) {}

  /** listAssignments */
  @Roles('administration')
  @Get()
  list(
    @Query(new QueryPipe(ASSIGNMENT_QUERY_RULES)) query: AssignmentQuery,
  ): Promise<AssignmentPage> {
    return this.assignments.list(query);
  }

  /** listAssignmentChecks */
  @Roles('administration')
  @Get('checks')
  listChecks(): Promise<{ data: AssignmentCheckView[] }> {
    return this.assignments.listChecks();
  }

  /** exportAssignments : fichier en pièce jointe (`etat_affectations_<jour>.pdf|xlsx`). */
  @Roles('administration')
  @Get('export')
  async export(
    @Query(new QueryPipe(EXPORT_QUERY_RULES)) query: ExportQuery,
  ): Promise<StreamableFile> {
    const file = await this.assignments.export(query);
    return new StreamableFile(file.content, {
      type: file.contentType,
      disposition: `attachment; filename="${file.fileName}"`,
      length: file.content.length,
    });
  }

  /** cancelAssignment */
  @Roles('administration')
  @Post(':assignmentId/cancellation')
  @HttpCode(204)
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assignmentId', assignmentIdPipe()) id: number,
    @Body(new BodyPipe(CANCELLATION_RULES)) input: CancellationInput,
  ): Promise<void> {
    await this.assignments.cancel(toActor(user), id, input);
  }
}
