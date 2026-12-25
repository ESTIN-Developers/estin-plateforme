import { Global, Module } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../database/prisma.service.js';
import { ReferenceData } from '../reference/reference-data.js';

/** Horloge, base de données et référentiel, communs à toutes les fonctionnalités. */
@Global()
@Module({
  providers: [Clock, PrismaService, ReferenceData],
  exports: [Clock, PrismaService, ReferenceData],
})
export class SharedModule {}
