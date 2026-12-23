import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Module global : les modules de ressources injectent `PrismaService` sans le réimporter. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
