import { Controller, Get, Inject, StreamableFile } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import type { DashboardCounters, DashboardView } from './dashboard.dto.js';
import { DashboardService } from './dashboard.service.js';

/**
 * Tableaux de bord (tag `dashboard` du contrat) : contenu selon le rôle (`kind`), compteurs du menu
 * et export Excel des indicateurs. Aucune route ne prend de paramètre.
 */
@Controller('pfe/dashboard')
export class DashboardController {
  constructor(@Inject(DashboardService) private readonly dashboard: DashboardService) {}

  /** getDashboard : contenu du rôle le plus élevé de l'appelant (R16). */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get()
  get(@CurrentUser() user: AuthenticatedUser): Promise<DashboardView> {
    return this.dashboard.get(toActor(user));
  }

  /** getDashboardCounters */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get('counters')
  counters(@CurrentUser() user: AuthenticatedUser): Promise<DashboardCounters> {
    return this.dashboard.counters(toActor(user));
  }

  /** exportDashboard : classeur en pièce jointe (`indicateurs_pfe.xlsx`). */
  @Roles('administration')
  @Get('export')
  async export(): Promise<StreamableFile> {
    const file = await this.dashboard.export();
    return new StreamableFile(file.content, {
      type: file.contentType,
      disposition: `attachment; filename="${file.fileName}"`,
      length: file.content.length,
    });
  }
}
