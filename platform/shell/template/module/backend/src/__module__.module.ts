import { Module } from '@nestjs/common';
import { __Module__Controller } from './__module__.controller.js';
import { __Module__Service } from './__module__.service.js';

/** Module NestJS importé par l'application hôte (platform/shell/api/src/modules.ts). */
@Module({
  controllers: [__Module__Controller],
  providers: [__Module__Service],
})
export class __Module__Module {}
