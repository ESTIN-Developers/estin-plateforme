import { Controller, Get, Injectable, Module, Param } from '@nestjs/common';
import { CORE_DATA_ID_PATTERNS, type Department } from '@estin/core-data-contracts';
import { Roles } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import { assertPattern, notFound } from '../common/errors.js';
import { mapDepartment } from '../common/mappers.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class DepartmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<Department[]> {
    // Le contrat ne fixe pas d'ordre pour cette liste courte ; la maquette 4011 renvoie
    // l'ordre des identifiants, que l'on reproduit pour la non-régression.
    const rows = await this.prisma.department.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, code: true, name: true, headTeacherId: true },
    });
    return rows.map(mapDepartment);
  }

  async get(departmentId: string): Promise<Department> {
    assertPattern(departmentId, CORE_DATA_ID_PATTERNS.department, 'path.departmentId');
    const row = await this.prisma.department.findUnique({
      where: { id: departmentId },
      select: { id: true, code: true, name: true, headTeacherId: true },
    });
    if (row === null) {
      notFound(departmentId);
    }
    return mapDepartment(row);
  }
}

@Controller('departments')
export class DepartmentsController {
  constructor(private readonly service: DepartmentsService) {}

  @Roles(...ALL_ROLES)
  @Get()
  async list(): Promise<{ data: Department[] }> {
    return { data: await this.service.list() };
  }

  @Roles(...ALL_ROLES)
  @Get(':departmentId')
  get(@Param('departmentId') departmentId: string): Promise<Department> {
    return this.service.get(departmentId);
  }
}

@Module({
  controllers: [DepartmentsController],
  providers: [DepartmentsService],
})
export class DepartmentsModule {}
