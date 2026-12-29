import { Module } from '@nestjs/common';
import { LitanPrismaService } from './database/litan-prisma.service.js';
import { AuditService } from './common/audit.service.js';
import { LitanAccessService } from './common/litan-access.service.js';
import { ReferentielService } from './referentiel/referentiel.service.js';
import { HealthController } from './health/health.controller.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { ReferentialsService } from './referentials/referentials.service.js';
import { ReferentialsController } from './referentials/referentials.controller.js';
import { MembersService } from './members/members.service.js';
import { MembersController } from './members/members.controller.js';
import { EquipmentService } from './equipment/equipment.service.js';
import { EquipmentController } from './equipment/equipment.controller.js';
import { ComponentsService } from './components/components.service.js';
import { ComponentsController } from './components/components.controller.js';
import { LoansService } from './loans/loans.service.js';
import { LoansController } from './loans/loans.controller.js';
import { MaintenanceService } from './maintenance/maintenance.service.js';
import { MaintenanceController } from './maintenance/maintenance.controller.js';
import { RequestsService } from './requests/requests.service.js';
import { RequestsController } from './requests/requests.controller.js';
import { AuditLogReadService } from './audit/audit-log.service.js';
import { AuditController } from './audit/audit.controller.js';
import { ExportsService } from './exports/exports.service.js';

/** Module NestJS « Matériel LITAN » branché dans l'API hôte (platform/shell/api/src/modules.ts). */
@Module({
  controllers: [
    HealthController,
    ReferentialsController,
    MembersController,
    EquipmentController,
    ComponentsController,
    LoansController,
    MaintenanceController,
    RequestsController,
    AuditController,
  ],
  providers: [
    LitanPrismaService,
    AuditService,
    LitanAccessService,
    ReferentielService,
    DashboardService,
    ReferentialsService,
    MembersService,
    EquipmentService,
    ComponentsService,
    LoansService,
    MaintenanceService,
    RequestsService,
    AuditLogReadService,
    ExportsService,
  ],
  exports: [LitanPrismaService],
})
export class LitanModule {}
