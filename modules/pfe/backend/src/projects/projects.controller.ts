import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import { QueryPipe } from '../common/validation.js';
import {
  PROJECT_QUERY_RULES,
  UPLOAD_OPTIONS,
  UploadBodyPipe,
  projectIdPipe,
  type DocumentView,
  type ProjectPage,
  type ProjectQuery,
  type ProjectSummaryView,
  type ProjectView,
  type UploadInput,
  type UploadedPdf,
} from './projects.dto.js';
import { ProjectsService } from './projects.service.js';

/**
 * Dossiers du PFE et dépôt des pièces (tag `projects` du contrat). Les chemins fixes (`mine`,
 * `supervised`) sont déclarés avant les chemins `:projectId`. Le téléchargement d'une pièce est dans
 * DocumentsController (`/documents/{documentId}/file`), même tag.
 */
@Controller('pfe/projects')
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  /** listProjects */
  @Roles('administration')
  @Get()
  list(@Query(new QueryPipe(PROJECT_QUERY_RULES)) query: ProjectQuery): Promise<ProjectPage> {
    return this.projects.list(query);
  }

  /** getMyProject */
  @Roles('student')
  @Get('mine')
  getMine(@CurrentUser() user: AuthenticatedUser): Promise<{ project: ProjectView | null }> {
    return this.projects.getMine(toActor(user));
  }

  /** listSupervisedProjects */
  @Roles('teacher', 'department-head')
  @Get('supervised')
  listSupervised(@CurrentUser() user: AuthenticatedUser): Promise<{ data: ProjectSummaryView[] }> {
    return this.projects.listSupervised(toActor(user));
  }

  /** getProject */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':projectId')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', projectIdPipe()) id: number,
  ): Promise<ProjectView> {
    return this.projects.get(toActor(user), id);
  }

  /**
   * uploadProjectDocument : multipart (`type`, `attestation`, fichier `file`). Le guard (rôles) passe
   * avant la lecture du corps ; multer lit le fichier en mémoire, au plus UPLOAD_MAX_BYTES (413 au-delà).
   */
  @Roles('student', 'teacher', 'department-head')
  @Post(':projectId/documents')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', projectIdPipe()) id: number,
    @Body(new UploadBodyPipe()) input: UploadInput,
    @UploadedFile() file: UploadedPdf | undefined,
  ): Promise<DocumentView> {
    return this.projects.upload(toActor(user), id, input, file?.buffer);
  }

  /** sendProjectReminder */
  @Roles('administration')
  @Post(':projectId/reminder')
  @HttpCode(200)
  remind(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', projectIdPipe()) id: number,
  ): Promise<{ recipients: string[] }> {
    return this.projects.remind(toActor(user), id);
  }
}
