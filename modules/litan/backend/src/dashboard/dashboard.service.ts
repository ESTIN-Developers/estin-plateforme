import { Injectable } from '@nestjs/common';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import type { LitanActor } from '../common/litan-access.service.js';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: LitanPrismaService) {}

  async getSummary(actor: LitanActor) {
    const now = new Date();
    const [
      statusGroups,
      activeLoans,
      pendingLoans,
      overdueLoans,
      components,
      openInterventions,
      openRequests,
      duePlans,
    ] = await Promise.all([
      this.prisma.equipment.groupBy({
        by: ['status'],
        where: { isArchived: false },
        _count: { _all: true },
      }),
      this.prisma.loan.count({ where: { status: 'APPROVED' } }),
      this.prisma.loan.count({ where: { status: 'PENDING' } }),
      this.prisma.loan.count({ where: { status: 'APPROVED', endDate: { lt: now } } }),
      this.prisma.component.findMany({ select: { quantity: true, minThreshold: true } }),
      this.prisma.intervention.count({ where: { status: 'OPEN' } }),
      this.prisma.request.count({
        where: { status: { in: ['PENDING', 'APPROVED', 'IN_PROGRESS'] } },
      }),
      this.prisma.maintenancePlan.count({ where: { isActive: true, nextDueAt: { lte: now } } }),
    ]);

    const equipmentByStatus: Record<string, number> = {
      AVAILABLE: 0,
      LOANED: 0,
      ASSIGNED: 0,
      MAINTENANCE: 0,
      BROKEN: 0,
    };
    let totalEquipment = 0;
    for (const g of statusGroups) {
      equipmentByStatus[g.status] = g._count._all;
      totalEquipment += g._count._all;
    }

    const lowStockComponents = components.filter((c) => c.quantity <= c.minThreshold).length;

    return {
      actor: {
        personId: actor.personId,
        litanRole: actor.litanRole,
        teamId: actor.teamId,
      },
      equipment: {
        total: totalEquipment,
        byStatus: equipmentByStatus,
      },
      loans: {
        active: activeLoans,
        pending: pendingLoans,
        overdue: overdueLoans,
      },
      components: {
        total: components.length,
        lowStock: lowStockComponents,
      },
      maintenance: {
        openInterventions,
        duePlans,
      },
      requests: {
        open: openRequests,
      },
    };
  }
}
