import { Module, type DynamicModule } from '@nestjs/common';
import { IdentityAuthModule, type IdentityAuthModuleOptions } from '@estin/identity-auth';
import { AcademicYearsModule } from './academic-years/academic-years.module.js';
import { CohortsModule } from './cohorts/cohorts.module.js';
import { CoreDataConfigModule } from './config/config.module.js';
import { DepartmentsModule } from './departments/departments.module.js';
import { FilesModule } from './files/files.module.js';
import { HealthController } from './health/health.controller.js';
import { ImportsModule } from './imports/imports.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RoomsModule } from './rooms/rooms.module.js';
import { StudentsModule } from './students/students.module.js';
import { TeachersModule } from './teachers/teachers.module.js';

export const RESOURCE_MODULES = [
  AcademicYearsModule,
  CohortsModule,
  DepartmentsModule,
  FilesModule,
  ImportsModule,
  NotificationsModule,
  RoomsModule,
  StudentsModule,
  TeachersModule,
];

/**
 * Application du service du référentiel.
 *
 * Le guard de `@estin/identity-auth` est global et fermé par défaut : chaque route porte
 * `@Roles(...)` ou `@Public()` (santé). `forRoot()` permet aux tests d'injecter un émetteur de
 * jetons local, sans Keycloak ni réseau.
 */
@Module({})
export class AppModule {
  static forRoot(authOptions: IdentityAuthModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CoreDataConfigModule,
        PrismaModule,
        IdentityAuthModule.forRoot(authOptions),
        ...RESOURCE_MODULES,
      ],
      controllers: [HealthController],
    };
  }
}
