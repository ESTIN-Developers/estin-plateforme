import { Module } from '@nestjs/common';
import { IdentityAuthModule } from '@estin/identity-auth';
import { CoreDataConfigModule } from './config/config.module.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RESOURCE_MODULES } from './app.module.js';

/** Module du r?f?rentiel pour l'application h?te : m?mes ressources qu'`AppModule`, sans options. */
@Module({
  imports: [CoreDataConfigModule, PrismaModule, IdentityAuthModule.forRoot(), ...RESOURCE_MODULES],
  controllers: [HealthController],
})
export class CoreDataModule {}
