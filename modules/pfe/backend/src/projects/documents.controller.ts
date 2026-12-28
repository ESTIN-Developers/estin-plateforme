import { Controller, Get, Header, Inject, Param, StreamableFile } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import { documentIdPipe } from './projects.dto.js';
import { ProjectsService } from './projects.service.js';

/** Content-Disposition d'une pièce : nom ASCII de repli, puis nom UTF-8 (RFC 6266). */
export function attachment(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/**
 * Téléchargement des pièces du dossier (tag `projects` du contrat, chemin `/documents/…`) : accès
 * contrôlé par le service (portée du dossier, refus journalisés), PDF en pièce jointe, jamais mis en cache.
 */
@Controller('pfe/documents')
export class DocumentsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  /** downloadDocument */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':documentId/file')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('documentId', documentIdPipe()) id: number,
  ): Promise<StreamableFile> {
    const file = await this.projects.download(toActor(user), id);
    return new StreamableFile(file.stream, {
      type: 'application/pdf',
      disposition: attachment(file.fileName),
      length: file.size,
    });
  }
}
