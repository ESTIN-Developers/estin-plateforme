import { Get } from '@nestjs/common';
import { toDay, today, addDays } from '../common/dates.js';
import { ComponentsService, type ComponentView } from '../components/components.service.js';
import { MaterielPrismaService } from '../database/materiel-prisma.service.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import { can } from '../lab/lab-roles.js';
import { RequestsService, type RequestView } from '../requests/requests.service.js';

export interface BackupView {
  at: string;
  fileName: string;
  sizeBytes: number;
}

/** Blocs selon le rôle (E2) ; `null` : bloc que le rôle ne voit pas. */
export interface DashboardView {
  equipment: number;
  myLoans: number | null;
  myRequests: number | null;
  lead: {
    lowStock: number;
    pendingRequests: number;
    openAnomalies: number;
    dueMaintenance: number;
    alerts: ComponentView[];
    toProcess: RequestView[];
  } | null;
  admin: { activeMembers: number; lastBackup: BackupView | null } | null;
}

const SHOWN = 5;

@LabController('materiel')
export class DashboardController {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly components: ComponentsService,
    private readonly requests: RequestsService,
  ) {}

  @Allow('member')
  @Get('dashboard')
  async dashboard(@Me() me: CurrentLabMember): Promise<DashboardView> {
    const mine = { closedAt: null, borrowerId: me.personId };
    const [equipment, myLoans, myRequests, lead, admin] = await Promise.all([
      this.prisma.equipment.count({ where: { state: { not: 'retired' } } }),
      can(me.role, 'borrowComponents') ? this.prisma.loan.count({ where: mine }) : null,
      can(me.role, 'declareRequests')
        ? this.prisma.supplyRequest.count({
            where: {
              requesterId: me.personId,
              status: { in: ['pending', 'approved', 'in_progress'] },
            },
          })
        : null,
      can(me.role, 'decideRequests') ? this.lead() : null,
      can(me.role, 'manageMembers') ? this.admin() : null,
    ]);
    return { equipment, myLoans, myRequests, lead, admin };
  }

  @Allow('manageMembers')
  @Get('backups/latest')
  async latestBackup(): Promise<{ backup: BackupView | null }> {
    const run = await this.prisma.backupRun.findFirst({ orderBy: { createdAt: 'desc' } });
    return {
      backup: run && {
        at: run.createdAt.toISOString(),
        fileName: run.fileName,
        sizeBytes: Number(run.sizeBytes),
      },
    };
  }

  private async lead(): Promise<DashboardView['lead']> {
    const [alerts, toProcess, openAnomalies, plans] = await Promise.all([
      this.components.list({ low: true }),
      this.requests.list({ status: 'pending' }),
      this.prisma.anomaly.count({ where: { status: { not: 'resolved' } } }),
      this.prisma.maintenancePlan.findMany({
        where: { active: true, equipment: { state: { not: 'retired' } } },
        select: { plannedOn: true, reminderDays: true },
      }),
    ]);
    return {
      lowStock: alerts.pagination.totalItems,
      pendingRequests: toProcess.pagination.totalItems,
      openAnomalies,
      dueMaintenance: plans.filter(
        (plan) => addDays(toDay(plan.plannedOn), -plan.reminderDays) <= today(),
      ).length,
      alerts: alerts.data.slice(0, SHOWN),
      toProcess: toProcess.data.slice(0, SHOWN),
    };
  }

  private async admin(): Promise<DashboardView['admin']> {
    const [activeMembers, { backup }] = await Promise.all([
      this.prisma.member.count({ where: { active: true } }),
      this.latestBackup(),
    ]);
    return { activeMembers, lastBackup: backup };
  }
}
