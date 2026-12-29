import { Module } from '@nestjs/common';
import { PfeIrisController } from './pfe-iris.controller.js';
import { PfeIrisService } from './pfe-iris.service.js';

/** Module NestJS importé par l'application hôte (platform/shell/api/src/modules.ts). */
@Module({
  controllers: [PfeIrisController],
  providers: [PfeIrisService],
})
export class PfeIrisModule {}
